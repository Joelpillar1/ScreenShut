#include "mf_encoder.h"

#include "audio_sample_utils.h"

#include <mfapi.h>
#include <mfidl.h>
#include <mferror.h>
#include <propvarutil.h>
#include <strmif.h>
#include <codecapi.h>

#include <algorithm>
#include <cstring>
#include <iostream>
#include <vector>

namespace {

bool succeeded(HRESULT hr, const char* label) {
    if (SUCCEEDED(hr)) {
        return true;
    }

    std::cerr << "ERROR: " << label << " failed (hr=0x" << std::hex << hr << std::dec << ")"
              << std::endl;
    return false;
}

void setFrameSize(IMFMediaType* type, UINT32 width, UINT32 height) {
    MFSetAttributeSize(type, MF_MT_FRAME_SIZE, width, height);
}

void setFrameRate(IMFMediaType* type, UINT32 fps) {
    MFSetAttributeRatio(type, MF_MT_FRAME_RATE, fps, 1);
}

void setPixelAspectRatio(IMFMediaType* type) {
    MFSetAttributeRatio(type, MF_MT_PIXEL_ASPECT_RATIO, 1, 1);
}

void setAudioFormat(IMFMediaType* type, UINT32 channels, UINT32 sampleRate, UINT32 bitsPerSample) {
    type->SetUINT32(MF_MT_AUDIO_NUM_CHANNELS, channels);
    type->SetUINT32(MF_MT_AUDIO_SAMPLES_PER_SECOND, sampleRate);
    type->SetUINT32(MF_MT_AUDIO_BITS_PER_SAMPLE, bitsPerSample);
}

void compositeWebcam(BYTE* destination, int width, int height, const BgraFrameView& webcamFrame) {
    if (!webcamFrame.data || webcamFrame.width <= 0 || webcamFrame.height <= 0 || width <= 0 || height <= 0) {
        return;
    }

    const int margin = std::max(16, std::min(width, height) / 60);
    const int maxOverlayWidth = std::max(2, width / 4);
    int overlayWidth = maxOverlayWidth;
    int overlayHeight = static_cast<int>(
        (static_cast<int64_t>(overlayWidth) * webcamFrame.height) / std::max(1, webcamFrame.width));
    const int maxOverlayHeight = std::max(2, height / 3);
    if (overlayHeight > maxOverlayHeight) {
        overlayHeight = maxOverlayHeight;
        overlayWidth = static_cast<int>(
            (static_cast<int64_t>(overlayHeight) * webcamFrame.width) / std::max(1, webcamFrame.height));
    }

    overlayWidth = std::max(2, std::min(overlayWidth, width - margin * 2));
    overlayHeight = std::max(2, std::min(overlayHeight, height - margin * 2));
    const int originX = std::max(0, width - overlayWidth - margin);
    const int originY = std::max(0, height - overlayHeight - margin);

    for (int y = 0; y < overlayHeight; y += 1) {
        const int sourceY = static_cast<int>((static_cast<int64_t>(y) * webcamFrame.height) / overlayHeight);
        BYTE* destinationRow = destination + ((originY + y) * width + originX) * 4;
        for (int x = 0; x < overlayWidth; x += 1) {
            const int sourceX = static_cast<int>((static_cast<int64_t>(x) * webcamFrame.width) / overlayWidth);
            const BYTE* source = webcamFrame.data + (sourceY * webcamFrame.width + sourceX) * 4;
            BYTE* target = destinationRow + x * 4;
            target[0] = source[0];
            target[1] = source[1];
            target[2] = source[2];
            target[3] = 255;
        }
    }
}

} // namespace

MFEncoder::~MFEncoder() {
    finalize();
}

bool MFEncoder::initialize(
    const std::wstring& outputPath,
    int width,
    int height,
    int fps,
    int bitrate,
    ID3D11Device* device,
    ID3D11DeviceContext* context,
    const AudioInputFormat* audioFormat) {
    width_ = (std::max(2, width) / 2) * 2;
    height_ = (std::max(2, height) / 2) * 2;
    fps_ = std::max(1, fps);
    device_ = device;
    context_ = context;

    if (!succeeded(MFStartup(MF_VERSION), "MFStartup")) {
        return false;
    }

    // --- Build H.264 video output type ---
    Microsoft::WRL::ComPtr<IMFMediaType> videoOutputType;
    if (!succeeded(MFCreateMediaType(&videoOutputType), "MFCreateMediaType(video output)")) {
        return false;
    }
    videoOutputType->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Video);
    videoOutputType->SetGUID(MF_MT_SUBTYPE, MFVideoFormat_H264);
    videoOutputType->SetUINT32(MF_MT_AVG_BITRATE, static_cast<UINT32>(std::max(1, bitrate)));
    videoOutputType->SetUINT32(MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive);
    // Low-latency: one output frame per input, no B-frame lookahead.
    videoOutputType->SetUINT32(MF_LOW_LATENCY, TRUE);
    setFrameSize(videoOutputType.Get(), static_cast<UINT32>(width_), static_cast<UINT32>(height_));
    setFrameRate(videoOutputType.Get(), static_cast<UINT32>(fps_));
    setPixelAspectRatio(videoOutputType.Get());

    // --- Build AAC audio output type (optional) ---
    Microsoft::WRL::ComPtr<IMFMediaType> audioOutputType;
    AudioInputFormat encoderAudioFormat{};
    if (audioFormat && audioFormat->sampleRate > 0 && audioFormat->channels > 0 && audioFormat->blockAlign > 0) {
        encoderAudioFormat = makeAacCompatibleAudioFormat(*audioFormat);
        if (!succeeded(MFCreateMediaType(&audioOutputType), "MFCreateMediaType(audio output)")) {
            return false;
        }
        audioOutputType->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Audio);
        audioOutputType->SetGUID(MF_MT_SUBTYPE, MFAudioFormat_AAC);
        setAudioFormat(audioOutputType.Get(), encoderAudioFormat.channels, encoderAudioFormat.sampleRate, 16);
        audioOutputType->SetUINT32(MF_MT_AUDIO_AVG_BYTES_PER_SECOND, 24'000);
        audioOutputType->SetUINT32(MF_MT_AAC_PAYLOAD_TYPE, 0);
    }

    // --- Create the file byte stream ---
    if (!succeeded(MFCreateFile(MF_ACCESSMODE_WRITE, MF_OPENMODE_DELETE_IF_EXIST,
                                MF_FILEFLAGS_NONE, outputPath.c_str(), &byteStream_),
                  "MFCreateFile")) {
        return false;
    }

    // --- Create progressive MPEG-4 media sink ---
    // Fragmented MP4 keeps moov early but Chromium/Studio often only play the
    // first fragments (short duration). Progressive MPEG-4 writes a real moov
    // with the full timeline on Finalize. Finalize must not hang — we stop
    // audio before draining video and pad A/V timelines for that reason.
    // Do NOT set MF_MPEG4SINK_MOOV_BEFORE_MDAT: on this pipeline Finalize then
    // fails with E_ACCESSDENIED (0x80070005) and the file is left without moov.
    if (!succeeded(MFCreateMPEG4MediaSink(byteStream_.Get(), videoOutputType.Get(),
                                          audioOutputType.Get(), &mediaSink_),
                  "MFCreateMPEG4MediaSink")) {
        return false;
    }

    // --- Create SinkWriter from media sink ---
    Microsoft::WRL::ComPtr<IMFAttributes> swAttributes;
    if (SUCCEEDED(MFCreateAttributes(&swAttributes, 2)) && swAttributes) {
        // Keep throttling enabled. DISABLE_THROTTLING lets the H.264 queue grow
        // until MFCreateMemoryBuffer fails (E_OUTOFMEMORY) and Finalize hangs.
        swAttributes->SetUINT32(MF_READWRITE_ENABLE_HARDWARE_TRANSFORMS, TRUE);
    }
    if (!succeeded(MFCreateSinkWriterFromMediaSink(mediaSink_.Get(), swAttributes.Get(), &sinkWriter_),
                  "MFCreateSinkWriterFromMediaSink")) {
        return false;
    }

    // Stream indices: the MPEG-4 sink assigns video=0, audio=1.
    videoStreamIndex_ = 0;
    audioStreamIndex_ = 1;

    // --- Set video input type (BGRA/RGB32) ---
    Microsoft::WRL::ComPtr<IMFMediaType> videoInputType;
    if (!succeeded(MFCreateMediaType(&videoInputType), "MFCreateMediaType(video input)")) {
        return false;
    }
    videoInputType->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Video);
    videoInputType->SetGUID(MF_MT_SUBTYPE, MFVideoFormat_RGB32);
    videoInputType->SetUINT32(MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive);
    videoInputType->SetUINT32(MF_MT_DEFAULT_STRIDE, static_cast<UINT32>(width_ * 4));
    setFrameSize(videoInputType.Get(), static_cast<UINT32>(width_), static_cast<UINT32>(height_));
    setFrameRate(videoInputType.Get(), static_cast<UINT32>(fps_));
    setPixelAspectRatio(videoInputType.Get());
    if (!succeeded(sinkWriter_->SetInputMediaType(videoStreamIndex_, videoInputType.Get(), nullptr),
                  "SetInputMediaType(video)")) {
        return false;
    }

    // --- Set audio input type (PCM 16-bit) ---
    if (audioOutputType) {
        Microsoft::WRL::ComPtr<IMFMediaType> audioInputType;
        if (!succeeded(MFCreateMediaType(&audioInputType), "MFCreateMediaType(audio input)")) {
            return false;
        }
        audioInputType->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Audio);
        audioInputType->SetGUID(MF_MT_SUBTYPE, encoderAudioFormat.subtype);
        setAudioFormat(audioInputType.Get(), encoderAudioFormat.channels, encoderAudioFormat.sampleRate,
                       encoderAudioFormat.bitsPerSample);
        audioInputType->SetUINT32(MF_MT_AUDIO_BLOCK_ALIGNMENT, encoderAudioFormat.blockAlign);
        audioInputType->SetUINT32(MF_MT_AUDIO_AVG_BYTES_PER_SECOND, encoderAudioFormat.avgBytesPerSec);
        audioInputType->SetUINT32(MF_MT_ALL_SAMPLES_INDEPENDENT, TRUE);
        if (!succeeded(sinkWriter_->SetInputMediaType(audioStreamIndex_, audioInputType.Get(), nullptr),
                      "SetInputMediaType(audio)")) {
            return false;
        }
        hasAudioStream_ = true;
        audioInputFormat_ = encoderAudioFormat;
        lastAudioEndHns_ = -1;
    }

    if (!succeeded(sinkWriter_->BeginWriting(), "BeginWriting")) {
        return false;
    }

    // Ask the H.264 encoder for ~1s keyframe spacing. Without this, some hardware
    // encoders emit very long GOPs that stall Chromium preview after ~30s.
    Microsoft::WRL::ComPtr<ICodecAPI> codecApi;
    const HRESULT gopServiceHr = sinkWriter_->GetServiceForStream(
        videoStreamIndex_, GUID_NULL, IID_PPV_ARGS(codecApi.ReleaseAndGetAddressOf()));
    if (SUCCEEDED(gopServiceHr) && codecApi) {
        VARIANT gop{};
        VariantInit(&gop);
        gop.vt = VT_UI4;
        gop.ulVal = static_cast<ULONG>(std::max(1, fps_));
        const HRESULT gopHr = codecApi->SetValue(&CODECAPI_AVEncMPVGOPSize, &gop);
        VariantClear(&gop);
        if (FAILED(gopHr)) {
            std::cerr << "WARN: Failed to set H.264 GOP size (hr=0x" << std::hex << gopHr
                      << std::dec << ")" << std::endl;
        }
    }

    return true;
}

bool MFEncoder::ensureStagingTexture(ID3D11Texture2D* texture) {
    if (stagingTexture_) {
        return true;
    }

    D3D11_TEXTURE2D_DESC desc{};
    texture->GetDesc(&desc);
    desc.Width = static_cast<UINT>(width_);
    desc.Height = static_cast<UINT>(height_);
    desc.MipLevels = 1;
    desc.ArraySize = 1;
    desc.Format = DXGI_FORMAT_B8G8R8A8_UNORM;
    desc.SampleDesc.Count = 1;
    desc.SampleDesc.Quality = 0;
    desc.Usage = D3D11_USAGE_STAGING;
    desc.BindFlags = 0;
    desc.CPUAccessFlags = D3D11_CPU_ACCESS_READ;
    desc.MiscFlags = 0;

    return succeeded(device_->CreateTexture2D(&desc, nullptr, &stagingTexture_),
                     "CreateTexture2D(staging)");
}

bool MFEncoder::copyFrameToBuffer(
    ID3D11Texture2D* texture,
    BYTE* destination,
    DWORD destinationSize,
    const BgraFrameView* webcamFrame) {
    if (!ensureStagingTexture(texture)) {
        return false;
    }

    context_->CopyResource(stagingTexture_.Get(), texture);

    D3D11_MAPPED_SUBRESOURCE mapped{};
    if (!succeeded(context_->Map(stagingTexture_.Get(), 0, D3D11_MAP_READ, 0, &mapped), "Map")) {
        return false;
    }

    const DWORD rowBytes = static_cast<DWORD>(width_ * 4);
    const DWORD requiredBytes = rowBytes * static_cast<DWORD>(height_);
    if (destinationSize < requiredBytes) {
        context_->Unmap(stagingTexture_.Get(), 0);
        std::cerr << "ERROR: Media Foundation buffer is too small" << std::endl;
        return false;
    }

    auto* source = static_cast<const BYTE*>(mapped.pData);
    for (int y = 0; y < height_; y += 1) {
        std::memcpy(destination + rowBytes * y, source + mapped.RowPitch * y, rowBytes);
    }
    if (webcamFrame) {
        compositeWebcam(destination, width_, height_, *webcamFrame);
    }

    context_->Unmap(stagingTexture_.Get(), 0);
    return true;
}

bool MFEncoder::copyBgraFrameToBuffer(const BgraFrameView& frame, BYTE* destination, DWORD destinationSize) {
    if (!frame.data || frame.width <= 0 || frame.height <= 0) {
        return false;
    }

    const DWORD rowBytes = static_cast<DWORD>(width_ * 4);
    const DWORD requiredBytes = rowBytes * static_cast<DWORD>(height_);
    if (destinationSize < requiredBytes) {
        std::cerr << "ERROR: Media Foundation webcam buffer is too small" << std::endl;
        return false;
    }

    if (frame.width == width_ && frame.height == height_) {
        for (DWORD i = 0; i < requiredBytes; i += 4) {
            destination[i] = frame.data[i];
            destination[i + 1] = frame.data[i + 1];
            destination[i + 2] = frame.data[i + 2];
            destination[i + 3] = 255;
        }
        return true;
    }

    for (int y = 0; y < height_; y += 1) {
        const int sourceY = static_cast<int>((static_cast<int64_t>(y) * frame.height) / height_);
        BYTE* destinationRow = destination + rowBytes * y;
        for (int x = 0; x < width_; x += 1) {
            const int sourceX = static_cast<int>((static_cast<int64_t>(x) * frame.width) / width_);
            const BYTE* source = frame.data + (sourceY * frame.width + sourceX) * 4;
            BYTE* target = destinationRow + x * 4;
            target[0] = source[0];
            target[1] = source[1];
            target[2] = source[2];
            target[3] = 255;
        }
    }

    return true;
}

bool MFEncoder::writeFrame(ID3D11Texture2D* texture, int64_t timestampHns, const BgraFrameView* webcamFrame) {
    std::scoped_lock writerLock(writerMutex_);
    if (!sinkWriter_ || finalized_) {
        return false;
    }

    // Callers pass presentation timestamps on a 0-based timeline. Do not re-base
    // them here — only enforce a monotonic increase for the sink writer.
    int64_t sampleTime = std::max<int64_t>(0, timestampHns);
    if (sampleTime <= lastTimestampHns_) {
        sampleTime = lastTimestampHns_ + (10'000'000LL / fps_);
    }
    const int64_t sampleDuration = 10'000'000LL / fps_;
    lastTimestampHns_ = sampleTime;
    if (firstTimestampHns_ < 0) {
        firstTimestampHns_ = sampleTime;
    }

    Microsoft::WRL::ComPtr<IMFMediaBuffer> buffer;
    const DWORD frameBytes = static_cast<DWORD>(width_ * height_ * 4);
    if (!succeeded(MFCreateMemoryBuffer(frameBytes, &buffer), "MFCreateMemoryBuffer")) {
        return false;
    }

    BYTE* data = nullptr;
    DWORD maxLength = 0;
    DWORD currentLength = 0;
    if (!succeeded(buffer->Lock(&data, &maxLength, &currentLength), "IMFMediaBuffer::Lock")) {
        return false;
    }

    const bool copied = copyFrameToBuffer(texture, data, maxLength, webcamFrame);
    buffer->Unlock();
    if (!copied) {
        return false;
    }
    buffer->SetCurrentLength(frameBytes);

    Microsoft::WRL::ComPtr<IMFSample> sample;
    if (!succeeded(MFCreateSample(&sample), "MFCreateSample")) {
        return false;
    }
    sample->AddBuffer(buffer.Get());
    sample->SetSampleTime(sampleTime);
    sample->SetSampleDuration(sampleDuration);

    return succeeded(sinkWriter_->WriteSample(videoStreamIndex_, sample.Get()), "WriteSample");
}

bool MFEncoder::writeBgraFrame(const BgraFrameView& frame, int64_t timestampHns) {
    std::scoped_lock writerLock(writerMutex_);
    if (!sinkWriter_ || finalized_) {
        return false;
    }

    int64_t sampleTime = std::max<int64_t>(0, timestampHns);
    if (sampleTime <= lastTimestampHns_) {
        sampleTime = lastTimestampHns_ + (10'000'000LL / fps_);
    }
    const int64_t sampleDuration = 10'000'000LL / fps_;
    lastTimestampHns_ = sampleTime;
    if (firstTimestampHns_ < 0) {
        firstTimestampHns_ = sampleTime;
    }

    Microsoft::WRL::ComPtr<IMFMediaBuffer> buffer;
    const DWORD frameBytes = static_cast<DWORD>(width_ * height_ * 4);
    if (!succeeded(MFCreateMemoryBuffer(frameBytes, &buffer), "MFCreateMemoryBuffer(webcam)")) {
        return false;
    }

    BYTE* data = nullptr;
    DWORD maxLength = 0;
    DWORD currentLength = 0;
    if (!succeeded(buffer->Lock(&data, &maxLength, &currentLength), "IMFMediaBuffer::Lock(webcam)")) {
        return false;
    }

    const bool copied = copyBgraFrameToBuffer(frame, data, maxLength);
    buffer->Unlock();
    if (!copied) {
        return false;
    }
    buffer->SetCurrentLength(frameBytes);

    Microsoft::WRL::ComPtr<IMFSample> sample;
    if (!succeeded(MFCreateSample(&sample), "MFCreateSample(webcam)")) {
        return false;
    }
    sample->AddBuffer(buffer.Get());
    sample->SetSampleTime(sampleTime);
    sample->SetSampleDuration(sampleDuration);

    return succeeded(sinkWriter_->WriteSample(videoStreamIndex_, sample.Get()), "WriteSample(webcam)");
}

bool MFEncoder::writeAudio(const BYTE* data, DWORD byteCount, int64_t timestampHns, int64_t durationHns) {
    std::scoped_lock writerLock(writerMutex_);
    if (!sinkWriter_ || finalized_ || !hasAudioStream_) {
        return false;
    }
    if (!data || byteCount == 0 || durationHns <= 0) {
        return true;
    }

    Microsoft::WRL::ComPtr<IMFMediaBuffer> buffer;
    if (!succeeded(MFCreateMemoryBuffer(byteCount, &buffer), "MFCreateMemoryBuffer(audio)")) {
        return false;
    }

    BYTE* destination = nullptr;
    DWORD maxLength = 0;
    DWORD currentLength = 0;
    if (!succeeded(buffer->Lock(&destination, &maxLength, &currentLength),
                   "IMFMediaBuffer::Lock(audio)")) {
        return false;
    }
    if (maxLength < byteCount) {
        buffer->Unlock();
        std::cerr << "ERROR: Media Foundation audio buffer is too small" << std::endl;
        return false;
    }
    std::memcpy(destination, data, byteCount);
    buffer->Unlock();
    buffer->SetCurrentLength(byteCount);

    Microsoft::WRL::ComPtr<IMFSample> sample;
    if (!succeeded(MFCreateSample(&sample), "MFCreateSample(audio)")) {
        return false;
    }
    sample->AddBuffer(buffer.Get());
    sample->SetSampleTime(std::max<int64_t>(0, timestampHns));
    sample->SetSampleDuration(durationHns);

    if (!succeeded(sinkWriter_->WriteSample(audioStreamIndex_, sample.Get()), "WriteSample(audio)")) {
        return false;
    }
    lastAudioEndHns_ = std::max<int64_t>(0, timestampHns) + durationHns;
    return true;
}

bool MFEncoder::writeSilenceAudio(int64_t timestampHns, int64_t durationHns) {
    if (!sinkWriter_ || !hasAudioStream_ || durationHns <= 0 ||
        audioInputFormat_.blockAlign == 0 || audioInputFormat_.sampleRate == 0) {
        return false;
    }

    const uint64_t frames = std::max<uint64_t>(
        1,
        static_cast<uint64_t>(
            (static_cast<uint64_t>(durationHns) * audioInputFormat_.sampleRate + 5'000'000ULL) /
            10'000'000ULL));
    const DWORD byteCount = static_cast<DWORD>(frames * audioInputFormat_.blockAlign);
    const int64_t actualDurationHns = static_cast<int64_t>(
        (frames * 10'000'000ULL) / std::max<UINT32>(1, audioInputFormat_.sampleRate));

    std::vector<BYTE> silence(byteCount, 0);
    Microsoft::WRL::ComPtr<IMFMediaBuffer> buffer;
    if (!succeeded(MFCreateMemoryBuffer(byteCount, &buffer), "MFCreateMemoryBuffer(audio pad)") ||
        !buffer) {
        return false;
    }

    BYTE* destination = nullptr;
    DWORD maxLength = 0;
    DWORD currentLength = 0;
    if (!succeeded(buffer->Lock(&destination, &maxLength, &currentLength),
                   "IMFMediaBuffer::Lock(audio pad)") ||
        !destination || maxLength < byteCount) {
        if (buffer) {
            buffer->Unlock();
        }
        return false;
    }
    std::memcpy(destination, silence.data(), byteCount);
    buffer->Unlock();
    buffer->SetCurrentLength(byteCount);

    Microsoft::WRL::ComPtr<IMFSample> sample;
    if (!succeeded(MFCreateSample(&sample), "MFCreateSample(audio pad)") || !sample) {
        return false;
    }
    sample->AddBuffer(buffer.Get());
    sample->SetSampleTime(std::max<int64_t>(0, timestampHns));
    sample->SetSampleDuration(actualDurationHns);
    if (!succeeded(sinkWriter_->WriteSample(audioStreamIndex_, sample.Get()),
                   "WriteSample(audio pad)")) {
        return false;
    }
    lastAudioEndHns_ = std::max<int64_t>(0, timestampHns) + actualDurationHns;
    return true;
}

bool MFEncoder::finalize() {
    std::scoped_lock writerLock(writerMutex_);
    if (finalized_) {
        return true;
    }

    finalized_ = true;
    bool ok = true;
    if (sinkWriter_) {
        // Pad audio up to the last video timestamp so AAC/H264 mux finalize
        // does not block waiting for a stream that ended early (or never
        // started). PCM byte length must match sample duration — a short
        // silence buffer with a long duration hangs Finalize on Windows 11.
        if (hasAudioStream_ && lastTimestampHns_ > 0 && audioInputFormat_.blockAlign > 0 &&
            audioInputFormat_.sampleRate > 0) {
            int64_t cursor = lastAudioEndHns_ >= 0 ? lastAudioEndHns_ : 0;
            // ~1s chunks keep WriteSample calls bounded on long recordings.
            constexpr int64_t kChunkHns = 10'000'000;
            uint64_t padChunks = 0;
            while (cursor + 10'000 < lastTimestampHns_) {
                const int64_t chunkHns =
                    std::min<int64_t>(kChunkHns, lastTimestampHns_ - cursor);
                if (!writeSilenceAudio(cursor, chunkHns)) {
                    std::cerr << "{\"event\":\"encoder-audio-pad-failed\",\"schemaVersion\":2,\"cursorHns\":"
                              << cursor << "}" << std::endl;
                    break;
                }
                cursor = lastAudioEndHns_;
                padChunks += 1;
                // Safety: never spin forever if timestamps refuse to advance.
                if (padChunks > 3600) {
                    break;
                }
            }
            if (padChunks > 0) {
                std::cerr << "{\"event\":\"encoder-audio-padded\",\"schemaVersion\":2,\"chunks\":"
                          << padChunks << ",\"audioEndHns\":" << lastAudioEndHns_ << "}"
                          << std::endl;
            }
        }

        std::cerr << "{\"event\":\"encoder-finalize-begin\",\"schemaVersion\":2}" << std::endl;
        // IMPORTANT (Windows 11 + AAC): do NOT call SinkWriter::Flush before
        // Finalize — Flush can hang Finalize indefinitely and also drops pending
        // samples. Do not call NotifyEndOfSegment either; Finalize places those
        // markers itself. Progressive MPEG-4 needs Finalize to write the moov.
        ok = succeeded(sinkWriter_->Finalize(), "SinkWriter::Finalize");
        std::cerr << "{\"event\":\"encoder-finalize-end\",\"schemaVersion\":2,\"ok\":"
                  << (ok ? "true" : "false") << "}" << std::endl;
        sinkWriter_.Reset();
        mediaSink_.Reset();
        if (byteStream_) {
            byteStream_->Flush();
            byteStream_.Reset();
        }
    }
    stagingTexture_.Reset();
    context_.Reset();
    device_.Reset();
    // Do not MFShutdown() here — process-wide and unsafe during teardown races.
    return ok;
}
