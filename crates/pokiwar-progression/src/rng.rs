/// Deterministic SplitMix64 PRNG used for out-of-battle Capture Orb rolls.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct SplitMix64(pub u64);

impl SplitMix64 {
    /// Creates a deterministic PRNG from a caller seed and roll counter.
    #[must_use]
    pub fn from_seed_and_roll(seed: u64, roll_index: u64) -> Self {
        let mut rng = Self(seed ^ roll_index.wrapping_mul(0x9e37_79b9_7f4a_7c15));
        // Advance once so sequential seeds decorrelate cleanly.
        let _ = rng.next_u64();
        rng
    }

    /// Advances internal state and returns the next 64-bit pseudo-random word.
    pub fn next_u64(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        z ^ (z >> 31)
    }

    /// Returns a uniform integer in `0..bound` using unbiased rejection sampling.
    pub fn next_range(&mut self, bound: u64) -> u64 {
        if bound <= 1 {
            return 0;
        }
        let threshold = (u64::MAX - bound + 1) % bound;
        loop {
            let value = self.next_u64();
            if value >= threshold {
                return value % bound;
            }
        }
    }
}
