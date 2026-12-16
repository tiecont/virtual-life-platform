//! Shared validation of roster identity for progression and the balance simulator.
use crate::Element;
use std::collections::{HashMap, HashSet};

pub struct Lineage<'a> {
    pub id: &'a str,
    pub line: &'a str,
    pub element: Element,
    pub tier: &'a str,
    pub rank: &'a str,
    pub form: Option<u8>,
    pub progression: &'a str,
    pub parent: Option<&'a str>,
    pub stats: [u32; 5],
}

pub fn validate_lineages<'a>(
    pets: impl Iterator<Item = Lineage<'a>>,
    errors: &mut Vec<String>,
) -> HashMap<String, String> {
    let mut lines = HashMap::<&str, Vec<Lineage<'_>>>::new();
    let mut elements = HashSet::new();
    let mut next = HashMap::new();
    for pet in pets {
        elements.insert((pet.element as u8, pet.tier));
        if pet.tier == "basic" {
            if pet.progression != "evolvable"
                || !matches!(pet.rank, "D" | "C" | "B" | "A")
                || !matches!(pet.form, Some(1..=3))
            {
                errors.push(format!("{}: expected a ranked common form 1..3", pet.id));
            }
        } else if pet.progression != "fixed_legendary"
            || pet.parent.is_some()
            || pet.form.is_some()
            || pet.line != pet.id
            || !matches!((pet.tier, pet.rank), ("s", "S") | ("mega", "mega"))
        {
            errors.push(format!(
                "{}: S+ must have a fixed rank, its own shard key and no evolution",
                pet.id
            ));
        }
        lines.entry(pet.line).or_default().push(pet);
    }
    if elements.len() != 5 * 3 {
        errors.push("Incomplete elemental roster".into());
    }
    for (key, mut line) in lines {
        if line.len() == 1 && line[0].tier != "basic" {
            continue;
        }
        line.sort_by_key(|p| p.form);
        if line.len() != 3
            || line.iter().enumerate().any(|(i, p)| {
                p.tier != "basic"
                    || p.form != Some((i + 1) as u8)
                    || p.element != line[0].element
                    || p.rank != line[0].rank
                    || p.parent != i.checked_sub(1).map(|j| line[j].id)
            })
        {
            errors.push(format!("Invalid common evolution line {key}: expected forms 1 -> 2 -> 3 of the same rank and element"));
            continue;
        }
        for pair in line.windows(2) {
            if pair[0]
                .stats
                .iter()
                .zip(&pair[1].stats)
                .any(|(a, b)| a >= b)
            {
                errors.push(format!("stats must strictly increase across {key}"));
            }
            next.insert(pair[0].id.to_owned(), pair[1].id.to_owned());
        }
    }
    next
}
