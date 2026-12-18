use serde::{Deserialize, Serialize};

use crate::{
    BoardImpact, BoardPatternAnchor, BoardPatternShape, GemFallMove, GemKind, GemSpawnItem,
    GemTransformChange, MatchClusterEvent, Side,
};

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

    pub(crate) fn clear_cells(&mut self, cells: &[u8]) -> Vec<GemKind> {
        let mut eaten = Vec::with_capacity(cells.len());
        for &cell in cells {
            if let Some(gem) = self.gem(cell) {
                eaten.push(gem);
                self.set(cell, None);
            }
        }
        eaten
    }

    pub(crate) fn set_cells(&mut self, cells: &[u8], to_gem: GemKind) -> Vec<GemTransformChange> {
        let mut changes = Vec::new();
        for &cell in cells {
            if let Some(from_gem) = self.gem(cell)
                && from_gem != to_gem
            {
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

    /// Deterministically resolves the anchor cell and deduplicated sorted target cells
    /// for a combinatorial [`BoardImpact`] on the 8x8 board, honoring an explicit player
    /// `target_cell` when provided for interactive row/col/zone Ultimate cards.
    pub(crate) fn resolve_impact_cells_targeted(
        &self,
        impact: BoardImpact,
        actor: Side,
        target_cell: Option<u8>,
        rng: &mut SplitMix64,
    ) -> (u8, Vec<u8>) {
        if let Some(cell) = target_cell
            && usize::from(cell) < BOARD_CELLS
            && !matches!(
                impact.shape,
                BoardPatternShape::GemHunt | BoardPatternShape::MeteorRain
            )
        {
            let cells = shape_cells(impact.shape, cell, impact.radius, impact.count);
            return (cell, cells);
        }
        self.resolve_impact_cells(impact, actor, rng)
    }

    /// Picks the highest-yield anchor cell for interactive row/col/zone cards (for AI or fallback).
    pub(crate) fn best_target_cell(&self, impact: BoardImpact) -> u8 {
        let mut best_cell = index(3, 3);
        let mut best_score = 0usize;
        for candidate in 0..BOARD_CELLS as u8 {
            let cells = shape_cells(impact.shape, candidate, impact.radius, impact.count);
            let mut score = cells.len();
            for &c in &cells {
                if self.gem(c) == Some(impact.focus_gem) {
                    score += 3;
                } else if matches!(self.gem(c), Some(GemKind::Sword | GemKind::Elemental)) {
                    score += 1;
                }
            }
            if score > best_score {
                best_score = score;
                best_cell = candidate;
            }
        }
        best_cell
    }

    /// Deterministically resolves the anchor cell and deduplicated sorted target cells
    /// for a combinatorial [`BoardImpact`] on the 8x8 board.
    pub(crate) fn resolve_impact_cells(
        &self,
        impact: BoardImpact,
        actor: Side,
        rng: &mut SplitMix64,
    ) -> (u8, Vec<u8>) {
        if impact.shape == BoardPatternShape::GemHunt {
            let max_cells = usize::from(impact.count.clamp(1, 20));
            let mut primary = Vec::new();
            let mut fallback = Vec::new();
            for cell in 0..BOARD_CELLS as u8 {
                if self.gem(cell) == Some(impact.focus_gem) {
                    primary.push(cell);
                } else if self.gem(cell).is_some() {
                    fallback.push(cell);
                }
            }
            let mut cells: Vec<u8> = primary.into_iter().take(max_cells).collect();
            if cells.len() < 4 {
                for cell in fallback {
                    if cells.len() >= 4.min(max_cells) {
                        break;
                    }
                    cells.push(cell);
                }
            }
            cells.sort_unstable();
            let anchor = cells.get(cells.len() / 2).copied().unwrap_or(index(3, 3));
            return (anchor, cells);
        }

        if impact.shape == BoardPatternShape::MeteorRain {
            let meteor_count = usize::from(impact.count.clamp(1, 18));
            let mut pool: Vec<u8> = (0..BOARD_CELLS as u8).collect();
            let mut picked = Vec::with_capacity(meteor_count);
            for _ in 0..meteor_count {
                if pool.is_empty() {
                    break;
                }
                let pick = rng.index(pool.len());
                picked.push(pool.swap_remove(pick));
            }
            picked.sort_unstable();
            let anchor = picked.get(picked.len() / 2).copied().unwrap_or(index(3, 3));
            return (anchor, picked);
        }

        let anchor = self.pick_impact_anchor(impact, actor);
        let cells = shape_cells(impact.shape, anchor, impact.radius, impact.count);
        (anchor, cells)
    }

    pub fn preview_impact_cells(&self, impact: BoardImpact, actor: Side) -> (u8, Vec<u8>) {
        let mut preview_rng = SplitMix64(0xA37E_1201_u64 ^ u64::from(impact.count));
        self.resolve_impact_cells(impact, actor, &mut preview_rng)
    }

    fn pick_impact_anchor(&self, impact: BoardImpact, actor: Side) -> u8 {
        match impact.anchor {
            BoardPatternAnchor::Center => index(3, 3),
            BoardPatternAnchor::TopSky => index(1, 3),
            BoardPatternAnchor::BottomEarth => index(6, 4),
            BoardPatternAnchor::CasterFlank => match actor {
                Side::Player => index(3, 1),
                Side::Opponent => index(3, 6),
            },
            BoardPatternAnchor::EnemyFlank => match actor {
                Side::Player => index(3, 6),
                Side::Opponent => index(3, 1),
            },
            BoardPatternAnchor::RichestGem | BoardPatternAnchor::RichestAttack => {
                let mut best_cell = index(3, 3);
                let mut best_score = 0usize;
                for candidate in 0..BOARD_CELLS as u8 {
                    let cells = shape_cells(impact.shape, candidate, impact.radius, impact.count);
                    let score = cells
                        .iter()
                        .filter(|&&c| match impact.anchor {
                            BoardPatternAnchor::RichestGem => self.gem(c) == Some(impact.focus_gem),
                            BoardPatternAnchor::RichestAttack => {
                                matches!(self.gem(c), Some(GemKind::Sword | GemKind::Elemental))
                            }
                            _ => false,
                        })
                        .count();
                    if score > best_score {
                        best_score = score;
                        best_cell = candidate;
                    }
                }
                best_cell
            }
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

    pub(crate) fn next_pm(&mut self) -> u16 {
        self.index(1000) as u16
    }
}

pub(crate) fn shape_cells(shape: BoardPatternShape, anchor: u8, radius: u8, count: u8) -> Vec<u8> {
    let ar = row(anchor) as isize;
    let ac = col(anchor) as isize;
    let r = isize::from(radius.clamp(1, 4));
    let mut marked = [false; BOARD_CELLS];
    let mut mark = |rr: isize, cc: isize| {
        if (0..BOARD_SIDE as isize).contains(&rr) && (0..BOARD_SIDE as isize).contains(&cc) {
            marked[usize::from(index(rr as usize, cc as usize))] = true;
        }
    };

    match shape {
        BoardPatternShape::RowSweep => {
            let rows = isize::from(count.clamp(1, 3));
            let start = (ar - rows / 2).clamp(0, BOARD_SIDE as isize - rows);
            for rr in start..start + rows {
                for cc in 0..BOARD_SIDE as isize {
                    mark(rr, cc);
                }
            }
        }
        BoardPatternShape::ColPierce => {
            let cols = isize::from(count.clamp(1, 3));
            let start = (ac - cols / 2).clamp(0, BOARD_SIDE as isize - cols);
            for cc in start..start + cols {
                for rr in 0..BOARD_SIDE as isize {
                    mark(rr, cc);
                }
            }
        }
        BoardPatternShape::CrossPlus => {
            let span = (r + 1).min(4);
            for d in -span..=span {
                mark(ar + d, ac);
                mark(ar, ac + d);
            }
        }
        BoardPatternShape::XSlash => {
            let span = (r + 1).min(4);
            for d in -span..=span {
                mark(ar + d, ac + d);
                mark(ar + d, ac - d);
            }
        }
        BoardPatternShape::SlashMain => {
            let thick = isize::from(radius.clamp(1, 2)) - 1;
            for d in -4..=4 {
                for w in -thick..=thick {
                    mark(ar + d, ac + d + w);
                }
            }
        }
        BoardPatternShape::SlashAnti => {
            let thick = isize::from(radius.clamp(1, 2)) - 1;
            for d in -4..=4 {
                for w in -thick..=thick {
                    mark(ar + d, ac - d + w);
                }
            }
        }
        BoardPatternShape::DiamondBurst => {
            let span = r.min(3);
            for dr in -span..=span {
                for dc in -span..=span {
                    if dr.abs() + dc.abs() <= span {
                        mark(ar + dr, ac + dc);
                    }
                }
            }
        }
        BoardPatternShape::SquareCrater => {
            let span = r.clamp(1, 2);
            for dr in -span..=span {
                for dc in -span..=span {
                    mark(ar + dr, ac + dc);
                }
            }
        }
        BoardPatternShape::HollowRing => {
            let span = r.clamp(1, 3);
            for dr in -span..=span {
                for dc in -span..=span {
                    if dr.abs().max(dc.abs()) == span {
                        mark(ar + dr, ac + dc);
                    }
                }
            }
        }
        BoardPatternShape::VChevron => {
            let span = (r + 1).clamp(2, 4);
            for d in 0..=span {
                mark(ar - d, ac - d);
                mark(ar - d, ac + d);
                if radius >= 3 {
                    mark(ar - d + 1, ac - d);
                    mark(ar - d + 1, ac + d);
                }
            }
        }
        BoardPatternShape::CaretFang => {
            let span = (r + 1).clamp(2, 4);
            for d in 0..=span {
                mark(ar + d, ac - d);
                mark(ar + d, ac + d);
                if radius >= 3 {
                    mark(ar + d - 1, ac - d);
                    mark(ar + d - 1, ac + d);
                }
            }
        }
        BoardPatternShape::CornerSigils => {
            let sz = isize::from(radius.clamp(1, 2));
            for dr in 0..sz {
                for dc in 0..sz {
                    mark(dr, dc);
                    mark(dr, BOARD_SIDE as isize - 1 - dc);
                    mark(BOARD_SIDE as isize - 1 - dr, dc);
                    mark(BOARD_SIDE as isize - 1 - dr, BOARD_SIDE as isize - 1 - dc);
                }
            }
        }
        BoardPatternShape::BorderVortex => {
            for i in 0..BOARD_SIDE as isize {
                if (i % 2 == 0) || radius >= 2 {
                    mark(0, i);
                    mark(BOARD_SIDE as isize - 1, i);
                    mark(i, 0);
                    mark(i, BOARD_SIDE as isize - 1);
                }
            }
        }
        BoardPatternShape::CheckerWeb => {
            let span = r.clamp(2, 3);
            let parity = (ar + ac) & 1;
            for dr in -span..=span {
                for dc in -span..=span {
                    if ((ar + dr + ac + dc) & 1) == parity {
                        mark(ar + dr, ac + dc);
                    }
                }
            }
        }
        BoardPatternShape::SpiralCoil => {
            const OFFSETS: [(isize, isize); 16] = [
                (0, 0),
                (0, 1),
                (1, 1),
                (1, 0),
                (1, -1),
                (0, -1),
                (-1, -1),
                (-1, 0),
                (-1, 1),
                (-1, 2),
                (0, 2),
                (1, 2),
                (2, 2),
                (2, 1),
                (2, 0),
                (2, -1),
            ];
            let take = usize::from(count.clamp(6, 16));
            for &(dr, dc) in OFFSETS.iter().take(take) {
                mark(ar + dr, ac + dc);
            }
        }
        BoardPatternShape::Starburst8 => {
            let span = r.clamp(2, 3);
            mark(ar, ac);
            for d in 1..=span {
                for &(dr, dc) in &[
                    (-1, 0),
                    (1, 0),
                    (0, -1),
                    (0, 1),
                    (-1, -1),
                    (-1, 1),
                    (1, -1),
                    (1, 1),
                ] {
                    if d == 1 || dr == 0 || dc == 0 || radius >= 3 {
                        mark(ar + dr * d, ac + dc * d);
                    }
                }
            }
        }
        BoardPatternShape::MeteorRain | BoardPatternShape::GemHunt => {
            mark(ar, ac);
        }
    }

    let cells: Vec<u8> = marked
        .iter()
        .enumerate()
        .filter_map(|(idx, &hit)| hit.then_some(idx as u8))
        .collect();
    if cells.is_empty() {
        vec![anchor]
    } else {
        cells
    }
}

pub(crate) fn square_3x3(center: u8) -> Vec<u8> {
    shape_cells(BoardPatternShape::SquareCrater, center, 1, 9)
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
