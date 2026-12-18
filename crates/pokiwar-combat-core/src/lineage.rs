//! Shared SOP v3.4 11-Rank × 3-Form roster identity validation for progression and balance-sim.
use crate::Element;
use std::collections::HashMap;

pub const CANONICAL_RANKS: [&str; 11] = [
    "D",
    "C",
    "B",
    "A",
    "S",
    "legendary",
    "mega",
    "mega_s",
    "galaxy",
    "titan",
    "ancient",
];

#[must_use]
pub fn is_canonical_rank(rank: &str) -> bool {
    CANONICAL_RANKS.contains(&rank)
}

pub struct Lineage<'a> {
    pub id: &'a str,
    pub line: &'a str,
    pub element: Element,
    pub rank: &'a str,
    pub form: u8,
    pub progression: &'a str,
    pub parent: Option<&'a str>,
    pub stats: [u32; 5],
}

pub fn validate_lineages<'a>(
    pets: impl Iterator<Item = Lineage<'a>>,
    errors: &mut Vec<String>,
) -> HashMap<String, String> {
    let mut lines = HashMap::<&str, Vec<Lineage<'_>>>::new();
    let mut next = HashMap::new();

    for pet in pets {
        if pet.progression != "evolvable" {
            errors.push(format!(
                "{}: progression_type must be \"evolvable\", got \"{}\"",
                pet.id, pet.progression
            ));
        }
        if !is_canonical_rank(pet.rank) {
            errors.push(format!(
                "{}: invalid rank \"{}\" (expected one of 11 canonical ranks D..ancient)",
                pet.id, pet.rank
            ));
        }
        if !(1..=3).contains(&pet.form) {
            errors.push(format!(
                "{}: form must be 1, 2, or 3, got {}",
                pet.id, pet.form
            ));
        }
        lines.entry(pet.line).or_default().push(pet);
    }

    for (key, mut line) in lines {
        line.sort_by_key(|p| p.form);
        if line.len() != 3
            || line.iter().enumerate().any(|(i, p)| {
                p.form != (i + 1) as u8
                    || p.element != line[0].element
                    || p.rank != line[0].rank
                    || p.parent != i.checked_sub(1).map(|j| line[j].id)
            })
        {
            errors.push(format!(
                "Invalid evolution line '{key}': expected forms 1 -> 2 -> 3 sharing identical rank and element"
            ));
            continue;
        }
        for pair in line.windows(2) {
            if pair[0]
                .stats
                .iter()
                .zip(&pair[1].stats)
                .any(|(a, b)| a >= b)
            {
                errors.push(format!(
                    "stats must strictly increase across evolution line '{key}' ({} -> {})",
                    pair[0].id, pair[1].id
                ));
            }
            next.insert(pair[0].id.to_owned(), pair[1].id.to_owned());
        }
    }

    next
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_line<'a>(
        prefix: &'a str,
        line: &'a str,
        element: Element,
        rank: &'a str,
        ids: [&'a str; 3],
    ) -> Vec<Lineage<'a>> {
        let _ = prefix;
        vec![
            Lineage {
                id: ids[0],
                line,
                element,
                rank,
                form: 1,
                progression: "evolvable",
                parent: None,
                stats: [1000, 50, 30, 90, 300],
            },
            Lineage {
                id: ids[1],
                line,
                element,
                rank,
                form: 2,
                progression: "evolvable",
                parent: Some(ids[0]),
                stats: [1200, 60, 38, 98, 360],
            },
            Lineage {
                id: ids[2],
                line,
                element,
                rank,
                form: 3,
                progression: "evolvable",
                parent: Some(ids[1]),
                stats: [1450, 72, 46, 106, 430],
            },
        ]
    }

    #[test]
    fn validates_three_form_lines_across_all_11_ranks() {
        let mut items = Vec::new();
        items.extend(make_line(
            "d",
            "d_line",
            Element::Wood,
            "D",
            ["d_01", "d_02", "d_03"],
        ));
        items.extend(make_line(
            "s",
            "s_line",
            Element::Water,
            "S",
            ["s_01", "s_02", "s_03"],
        ));
        items.extend(make_line(
            "anc",
            "anc_line",
            Element::Fire,
            "ancient",
            ["anc_01", "anc_02", "anc_03"],
        ));
        let mut errors = Vec::new();
        let next = validate_lineages(items.into_iter(), &mut errors);
        assert!(errors.is_empty(), "unexpected errors: {errors:?}");
        assert_eq!(next.get("d_01").map(String::as_str), Some("d_02"));
        assert_eq!(next.get("d_02").map(String::as_str), Some("d_03"));
        assert_eq!(next.get("s_01").map(String::as_str), Some("s_02"));
        assert_eq!(next.get("anc_02").map(String::as_str), Some("anc_03"));
        assert!(!next.contains_key("anc_03"));
    }

    #[test]
    fn rejects_fixed_legendary_single_form_and_rank_mismatch() {
        let mut errors = Vec::new();
        let bad = vec![
            Lineage {
                id: "solo_boss",
                line: "solo_line",
                element: Element::Metal,
                rank: "S",
                form: 3,
                progression: "fixed_legendary",
                parent: None,
                stats: [2000, 100, 65, 125, 700],
            },
            Lineage {
                id: "mix_01",
                line: "mix_line",
                element: Element::Earth,
                rank: "B",
                form: 1,
                progression: "evolvable",
                parent: None,
                stats: [1100, 56, 36, 96, 385],
            },
            Lineage {
                id: "mix_02",
                line: "mix_line",
                element: Element::Earth,
                rank: "A",
                form: 2,
                progression: "evolvable",
                parent: Some("mix_01"),
                stats: [1300, 66, 43, 104, 450],
            },
            Lineage {
                id: "mix_03",
                line: "mix_line",
                element: Element::Earth,
                rank: "A",
                form: 3,
                progression: "evolvable",
                parent: Some("mix_02"),
                stats: [1500, 76, 50, 112, 520],
            },
        ];
        validate_lineages(bad.into_iter(), &mut errors);
        assert!(errors.iter().any(|e| e.contains("evolvable")));
        assert!(errors.iter().any(|e| e.contains("solo_line")));
        assert!(errors.iter().any(|e| e.contains("mix_line")));
    }
}
