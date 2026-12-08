use serde::{Deserialize, Serialize};

use crate::{GemFallMove, GemKind, GemSpawnItem, GemTransformChange, MatchClusterEvent};

pub const BOARD_SIDE: usize = 8;
pub const BOARD_CELLS: usize = BOARD_SIDE * BOARD_SIDE;
const MAX_BOARD_GEN_ATTEMPTS: usize = 64;
const MAX_SHUFFLE_ATTEMPTS: usize = 32;

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MatchShape {
    Line3,
    Line4,
    Line5,
    ShapeL,
    ShapeT,
}

impl MatchShape {
    pub(crate) const fn earns_extra_turn(self) -> bool {
        !matches!(self, Self::Line3)
    }

    pub(crate) const fn bonus(self) -> u64 {
        match self {
            Self::Line3 | Self::Line4 => 0,
            Self::ShapeL => 8,
            Self::Line5 | Self::ShapeT => 10,
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MatchCluster {
    pub shape: MatchShape,
    pub gem: GemKind,
    pub cells: Vec<u8>,
    pub shape_mult_pm: u16,
}

impl MatchCluster {
    pub(crate) fn event(&self) -> MatchClusterEvent {
        MatchClusterEvent {
            shape: self.shape,
            gem: self.gem,
            anchor_cell: self.cells[(self.cells.len() - 1) / 2],
            cells: self.cells.clone(),
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(transparent)]
pub struct Board([[Option<GemKind>; BOARD_SIDE]; BOARD_SIDE]);

impl Board {
    const EMPTY: Self = Self([[None; BOARD_SIDE]; BOARD_SIDE]);

    pub fn from_cells(cells: [GemKind; BOARD_CELLS]) -> Self {
        Self(std::array::from_fn(|row| {
            std::array::from_fn(|col| Some(cells[row * BOARD_SIDE + col]))
        }))
    }

    pub fn gem(&self, cell: u8) -> Option<GemKind> {
        self.0
            .get(row(cell))
            .and_then(|cells| cells.get(col(cell)))
            .copied()
            .flatten()
    }

    pub fn cells(&self) -> impl Iterator<Item = Option<GemKind>> + '_ {
        self.0.iter().flatten().copied()
    }

    fn set(&mut self, cell: u8, gem: Option<GemKind>) {
        self.0[row(cell)][col(cell)] = gem;
    }

    pub fn legal_moves(&self) -> Vec<(u8, u8)> {
        let mut moves = Vec::new();
        for from in 0..BOARD_CELLS as u8 {
            for to in neighbors(from)
                .into_iter()
                .flatten()
                .filter(|&to| to > from)
            {
                if self.try_swap(from, to).is_ok() {
                    moves.push((from, to));
                }
            }
        }
        moves
    }

    pub(crate) fn try_swap(&self, from: u8, to: u8) -> Result<Self, &'static str> {
        if usize::from(from) >= BOARD_CELLS || usize::from(to) >= BOARD_CELLS {
            return Err("out_of_bounds");
        }
        if !neighbors(from).contains(&Some(to)) {
            return Err("not_adjacent");
        }
        let first = self.gem(from);
        let second = self.gem(to);
        if first == second || first.is_none() || second.is_none() {
            return Err("same_gem");
        }
        let mut swapped = *self;
        swapped.set(from, second);
        swapped.set(to, first);
        // On a stable board, a new run must touch one of the swapped cells.
        if !swapped.forms_match_at(from) && !swapped.forms_match_at(to) {
            return Err("no_match");
        }
        Ok(swapped)
    }

    fn forms_match_at(&self, cell: u8) -> bool {
        let gem = self.gem(cell);
        let matches_axis = |coordinate, at: &dyn Fn(usize) -> Option<GemKind>| {
            let before = (0..coordinate)
                .rev()
                .take_while(|&at_index| at(at_index) == gem)
                .count();
            let after = (coordinate + 1..BOARD_SIDE)
                .take_while(|&at_index| at(at_index) == gem)
                .count();
            before + after >= 2
        };
        matches_axis(col(cell), &|x| self.0[row(cell)][x])
            || matches_axis(row(cell), &|y| self.0[y][col(cell)])
    }

    pub fn find_matches(&self) -> Vec<MatchCluster> {
        let horizontal = self.run_marks(false);
        let vertical = self.run_marks(true);
        let mut marked = std::array::from_fn::<_, BOARD_CELLS, _>(|index| {
            horizontal[index].length != 0 || vertical[index].length != 0
        });
        let mut clusters = Vec::new();
        for start in 0..BOARD_CELLS as u8 {
            if !marked[usize::from(start)] {
                continue;
            }
            let gem = self
                .gem(start)
                .expect("only occupied cells can belong to runs");
            let mut cells = Vec::new();
            let mut pending = vec![start];
            marked[usize::from(start)] = false;
            while let Some(cell) = pending.pop() {
                cells.push(cell);
                for adjacent in neighbors(cell).into_iter().flatten() {
                    if marked[usize::from(adjacent)] && self.gem(adjacent) == Some(gem) {
                        marked[usize::from(adjacent)] = false;
                        pending.push(adjacent);
                    }
                }
            }
            cells.sort_unstable();
            let (shape, shape_mult_pm) = classify(&cells, &horizontal, &vertical);
            clusters.push(MatchCluster {
                shape,
                gem,
                cells,
                shape_mult_pm,
            });
        }
        clusters
    }

    fn run_marks(&self, vertical: bool) -> [RunMark; BOARD_CELLS] {
        let mut marks = [RunMark::default(); BOARD_CELLS];
        for line in 0..BOARD_SIDE {
            let cell = |offset| {
                if vertical {
                    index(offset, line)
                } else {
                    index(line, offset)
                }
            };
            let mut start = 0;
            while start < BOARD_SIDE {
                let gem = self.gem(cell(start));
                let mut end = start + 1;
                while end < BOARD_SIDE && self.gem(cell(end)) == gem {
                    end += 1;
                }
                if gem.is_some() && end - start >= 3 {
                    for offset in start..end {
                        marks[usize::from(cell(offset))] = RunMark {
                            length: end - start,
                            interior: offset > start && offset + 1 < end,
                        };
                    }
                }
                start = end;
            }
        }
        marks
    }

    pub(crate) fn clear(&mut self, clusters: &[MatchCluster]) {
        for cell in clusters.iter().flat_map(|cluster| &cluster.cells) {
            self.set(*cell, None);
        }
    }

    pub(crate) fn refill(&mut self, rng: &mut SplitMix64) -> (Vec<GemFallMove>, Vec<GemSpawnItem>) {
        let mut moves = Vec::new();
        let mut spawns = Vec::new();
        for col in 0..BOARD_SIDE {
            let mut write_row = BOARD_SIDE;
            for read_row in (0..BOARD_SIDE).rev() {
                let Some(gem) = self.0[read_row][col] else {
                    continue;
                };
                write_row -= 1;
                if read_row != write_row {
                    self.0[write_row][col] = Some(gem);
                    self.0[read_row][col] = None;
                    moves.push(GemFallMove {
                        from: index(read_row, col),
                        to: index(write_row, col),
                        gem,
                    });
                }
            }
        }
        for col in 0..BOARD_SIDE {
            for row in 0..BOARD_SIDE {
                if self.0[row][col].is_some() {
                    break;
                }
                let gem = rng.gem();
                self.0[row][col] = Some(gem);
                spawns.push(GemSpawnItem {
                    cell: index(row, col),
                    gem,
                    drop_rows: (row + 1) as u8,
                });
            }
        }
        (moves, spawns)
    }

    pub(crate) fn transform_gems(
        &mut self,
        from_gem: GemKind,
        to_gem: GemKind,
    ) -> Vec<GemTransformChange> {
        let mut changes = Vec::new();
        for cell in 0..BOARD_CELLS as u8 {
            if self.gem(cell) == Some(from_gem) {
                self.set(cell, Some(to_gem));
                changes.push(GemTransformChange {
                    cell,
                    from_gem,
                    to_gem,
                });
            }
        }
        changes
    }

    pub(crate) fn generate(rng: &mut SplitMix64) -> Self {
        for _ in 0..MAX_BOARD_GEN_ATTEMPTS {
            let mut board = Self::EMPTY;
            for row in 0..BOARD_SIDE {
                for col in 0..BOARD_SIDE {
                    let mut choices = GemKind::ALL;
                    let mut count = choices.len();
                    for gem in [
                        forbidden_gem(col, |x| board.0[row][x]),
                        forbidden_gem(row, |y| board.0[y][col]),
                    ]
                    .into_iter()
                    .flatten()
                    {
                        if let Some(position) =
                            choices[..count].iter().position(|&choice| choice == gem)
                        {
                            count -= 1;
                            choices.swap(position, count);
                        }
                    }
                    board.0[row][col] = Some(choices[rng.index(count)]);
                }
            }
            if !board.legal_moves().is_empty() {
                return board;
            }
        }
        Self::fallback()
    }

    pub(crate) fn shuffle(&mut self, rng: &mut SplitMix64) {
        let original: [GemKind; BOARD_CELLS] = std::array::from_fn(|cell| {
            self.gem(cell as u8).expect("shuffle requires a full board")
        });
        for _ in 0..MAX_SHUFFLE_ATTEMPTS {
            let mut cells = original;
            for upper in (1..BOARD_CELLS).rev() {
                cells.swap(upper, rng.index(upper + 1));
            }
            let board = Self::from_cells(cells);
            if board.find_matches().is_empty() && !board.legal_moves().is_empty() {
                *self = board;
                return;
            }
        }
        *self = Self::generate(rng);
    }

    fn fallback() -> Self {
        let mut cells = std::array::from_fn(|cell| {
            GemKind::ALL[(cell / BOARD_SIDE * 2 + cell % BOARD_SIDE) % 5]
        });
        cells[1] = GemKind::Sword;
        cells[10] = GemKind::Sword;
        Self::from_cells(cells)
    }
}

fn forbidden_gem(coordinate: usize, at: impl Fn(usize) -> Option<GemKind>) -> Option<GemKind> {
    if coordinate >= 2 && at(coordinate - 1) == at(coordinate - 2) {
        return at(coordinate - 1);
    }
    None
}

#[derive(Clone, Copy, Default)]
struct RunMark {
    length: usize,
    interior: bool,
}

fn classify(
    cells: &[u8],
    horizontal: &[RunMark; BOARD_CELLS],
    vertical: &[RunMark; BOARD_CELLS],
) -> (MatchShape, u16) {
    let mut longest = 0;
    let mut intersections = 0;
    let mut crosses_interior = false;
    for &cell in cells {
        let h = horizontal[usize::from(cell)];
        let v = vertical[usize::from(cell)];
        longest = longest.max(h.length).max(v.length);
        if h.length > 0 && v.length > 0 {
            intersections += 1;
            crosses_interior |= h.interior || v.interior;
        }
    }
    match (intersections, crosses_interior, longest) {
        (2.., _, _) | (_, true, _) => (MatchShape::ShapeT, 2000),
        (1, false, 5..) => (MatchShape::ShapeL, 2000),
        (1, false, _) => (MatchShape::ShapeL, 1850),
        (_, _, 5..) => (MatchShape::Line5, 2000),
        (_, _, 4) => (MatchShape::Line4, 1500),
        _ => (MatchShape::Line3, 1000),
    }
}

fn neighbors(cell: u8) -> [Option<u8>; 4] {
    let (row, col) = (row(cell), col(cell));
    [
        (row > 0).then(|| index(row - 1, col)),
        (col > 0).then(|| index(row, col - 1)),
        (col + 1 < BOARD_SIDE).then(|| index(row, col + 1)),
        (row + 1 < BOARD_SIDE).then(|| index(row + 1, col)),
    ]
}

const fn index(row: usize, col: usize) -> u8 {
    (row * BOARD_SIDE + col) as u8
}

const fn row(cell: u8) -> usize {
    cell as usize / BOARD_SIDE
}

const fn col(cell: u8) -> usize {
    cell as usize % BOARD_SIDE
}

pub(crate) struct SplitMix64(pub u64);

impl SplitMix64 {
    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }

    fn index(&mut self, len: usize) -> usize {
        (((self.next() >> 32) * len as u64) >> 32) as usize
    }

    fn gem(&mut self) -> GemKind {
        GemKind::ALL[self.index(GemKind::ALL.len())]
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fallback_has_no_initial_runs_and_supports_the_intended_swap() {
        let board = Board::fallback();
        assert!(board.find_matches().is_empty());
        assert!(board.legal_moves().contains(&(2, 10)));
    }

    #[test]
    fn splitmix64_matches_the_zero_seed_reference_vector() {
        let mut rng = SplitMix64(0);
        assert_eq!(rng.next(), 0xe220_a839_7b1d_cdaf);
        assert_eq!(rng.next(), 0x6e78_9e6a_a1b9_65f4);
        assert_eq!(rng.next(), 0x06c4_5d18_8009_454f);
    }
}
