#include "wav_writer.h"

#include <filesystem>
#include <iostream>

namespace {

void writeLe32(std::ostream& out, uint32_t value) {
    const unsigned char bytes[4] = {
        static_cast<unsigned char>(value & 0xff),
        static_cast<unsigned char>((value >> 8) & 0xff),
        static_cast<unsigned char>((value >> 16) & 0xff),
        static_cast<unsigned char>((value >> 24) & 0xff),
    };
    out.write(reinterpret_cast<const char*>(bytes), 4);
}

void writeLe16(std::ostream& out, uint16_t value) {
    const unsigned char bytes[2] = {
        static_cast<unsigned char>(value & 0xff),
        static_cast<unsigned char>((value >> 8) & 0xff),
    };
    out.write(reinterpret_cast<const char*>(bytes), 2);
}

} // namespace

WavWriter::~WavWriter() {
    close();
}

bool WavWriter::writeHeader(uint32_t dataBytes) {
    if (!file_.is_open()) {
        return false;
    }

    file_.seekp(0, std::ios::beg);
    const uint32_t byteRate = sampleRate_ * blockAlign_;
    const uint32_t riffSize = 36 + dataBytes;

    file_.write("RIFF", 4);
    writeLe32(file_, riffSize);
    file_.write("WAVE", 4);
    file_.write("fmt ", 4);
    writeLe32(file_, 16); // PCM fmt chunk size
    writeLe16(file_, 1); // PCM format
    writeLe16(file_, static_cast<uint16_t>(channels_));
    writeLe32(file_, sampleRate_);
    writeLe32(file_, byteRate);
    writeLe16(file_, static_cast<uint16_t>(blockAlign_));
    writeLe16(file_, static_cast<uint16_t>(bitsPerSample_));
    file_.write("data", 4);
    writeLe32(file_, dataBytes);
    return static_cast<bool>(file_);
}

bool WavWriter::open(const std::wstring& path, UINT32 sampleRate, UINT32 channels, UINT32 bitsPerSample) {
    std::scoped_lock lock(mutex_);
    if (file_.is_open()) {
        return false;
    }
    if (sampleRate == 0 || channels == 0 || bitsPerSample == 0 || (bitsPerSample % 8) != 0) {
        return false;
    }

    path_ = path;
    sampleRate_ = sampleRate;
    channels_ = channels;
    bitsPerSample_ = bitsPerSample;
    blockAlign_ = channels_ * (bitsPerSample_ / 8);
    dataBytes_ = 0;
    headerWritten_ = false;

    file_.open(std::filesystem::path(path_), std::ios::binary | std::ios::trunc);
    if (!file_.is_open()) {
        std::cerr << "ERROR: Failed to open WAV output path" << std::endl;
        return false;
    }

    // Placeholder header; rewritten on close with the real data size.
    if (!writeHeader(0)) {
        file_.close();
        return false;
    }
    headerWritten_ = true;
    return true;
}

bool WavWriter::write(const BYTE* data, DWORD byteCount) {
    std::scoped_lock lock(mutex_);
    if (!file_.is_open() || !data || byteCount == 0) {
        return true;
    }
    file_.write(reinterpret_cast<const char*>(data), static_cast<std::streamsize>(byteCount));
    if (!file_) {
        return false;
    }
    dataBytes_ += byteCount;
    return true;
}

bool WavWriter::close() {
    std::scoped_lock lock(mutex_);
    if (!file_.is_open()) {
        return true;
    }

    const uint32_t clampedDataBytes =
        dataBytes_ > 0xffffffffull ? 0xffffffffu : static_cast<uint32_t>(dataBytes_);
    if (headerWritten_) {
        writeHeader(clampedDataBytes);
    }
    file_.flush();
    file_.close();
    headerWritten_ = false;
    return true;
}
