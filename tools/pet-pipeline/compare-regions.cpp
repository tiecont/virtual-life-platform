// Find candidate pairs by mean absolute difference on RGB descriptors.
// Stream compact indices, leaving final verification to the full descriptors.
#include <array>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <vector>
int main(int argc, char **argv) {
    if (argc != 2) return 1;
    const size_t count = std::strtoul(argv[1], nullptr, 10);
    using Row = std::array<uint8_t, 192>;
    std::vector<Row> rows;
    Row row;
    while (std::fread(&row, sizeof row, 1, stdin)) rows.push_back(row);
    if (rows.size()<count || rows.size()>65535) return 1;
    #pragma omp parallel for schedule(dynamic, 128) num_threads(5)
    for (size_t i=0; i<count; ++i) {
        std::vector<uint16_t> matches;
        for (size_t j=i+1; j<rows.size(); ++j) {
            unsigned sum=0;
            for (size_t k=0; k<192; ++k)
                sum += std::abs(int(rows[i][k])-int(rows[j][k]));
            if (sum <= 192*27) {
                matches.push_back(i);
                matches.push_back(j);
                matches.push_back(sum);
            }
        }
        std::fwrite(matches.data(), sizeof(uint16_t), matches.size(), stdout);
    }
}
