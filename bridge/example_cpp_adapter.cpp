// FMCW-SLAM Studio — C++17 Binary Protocol Adapter Example
// Compile: g++ -O3 -std=c++17 bridge/example_cpp_adapter.cpp -o build/fmcw_cpp_adapter
// Reads little-endian 40-byte FMCW point records (preserving int64_t nanosecond timestamps) from stdin/file.

#include <cstdint>
#include <cstdio>
#include <fstream>
#include <iostream>
#include <vector>

#pragma pack(push, 1)
struct FmcwFrameHeader {
  uint32_t magic;       // 0x464D4357 ('FMCW')
  uint32_t frameIndex;
  uint32_t pointCount;
  uint32_t version;
};

struct FmcwPointBin {
  float x, y, z;
  float intensity;
  float doppler;
  float rangeStd;
  float dopplerStd;
  uint32_t ring;
  int64_t timestampNs;
};
#pragma pack(pop)

int main(int argc, char** argv) {
  if (argc < 2) {
    std::cout << "Usage: ./fmcw_cpp_adapter <frame.fmcwbin>\n";
    return 0;
  }
  std::ifstream in(argv[1], std::ios::binary);
  if (!in) {
    std::cerr << "Failed to open " << argv[1] << "\n";
    return 1;
  }
  FmcwFrameHeader hdr{};
  in.read(reinterpret_cast<char*>(&hdr), sizeof(hdr));
  if (hdr.magic != 0x464D4357u) {
    std::cerr << "Invalid FMCW binary magic\n";
    return 2;
  }
  std::vector<FmcwPointBin> pts(hdr.pointCount);
  in.read(reinterpret_cast<char*>(pts.data()), static_cast<std::streamsize>(pts.size() * sizeof(FmcwPointBin)));
  std::cout << "{\"frameIndex\":" << hdr.frameIndex
            << ",\"pointCount\":" << pts.size()
            << ",\"firstTimestampNs\":\"" << (pts.empty() ? 0 : pts[0].timestampNs) << "\"}\n";
  return 0;
}
