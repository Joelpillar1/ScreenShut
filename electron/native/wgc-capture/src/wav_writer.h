#pragma once

#include <Windows.h>

#include <cstdint>
#include <fstream>
#include <mutex>
#include <string>

// Minimal PCM WAV writer. Avoids Media Foundation AAC Finalize hangs by keeping
// mic/system audio out of the H.264 MP4 sink on Windows 11.
class WavWriter {
public:
    WavWriter() = default;
    ~WavWriter();

    WavWriter(const WavWriter&) = delete;
    WavWriter& operator=(const WavWriter&) = delete;

    bool open(const std::wstring& path, UINT32 sampleRate, UINT32 channels, UINT32 bitsPerSample);
    bool write(const BYTE* data, DWORD byteCount);
    bool close();
    bool isOpen() const { return file_.is_open(); }
    const std::wstring& path() const { return path_; }

private:
    bool writeHeader(uint32_t dataBytes);

    std::mutex mutex_;
    std::ofstream file_;
    std::wstring path_;
    UINT32 sampleRate_ = 0;
    UINT32 channels_ = 0;
    UINT32 bitsPerSample_ = 0;
    UINT32 blockAlign_ = 0;
    uint64_t dataBytes_ = 0;
    bool headerWritten_ = false;
};
