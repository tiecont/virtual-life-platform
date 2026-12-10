use std::fmt::Write;

use pokiwar_combat_core::Element;

use crate::sim::{ELEMENTS_ORDER, SimulationReport, TierFilter};

fn element_label(element: Element) -> &'static str {
    match element {
        Element::Metal => "Metal",
        Element::Wood => "Wood",
        Element::Water => "Water",
        Element::Fire => "Fire",
        Element::Earth => "Earth",
    }
}

fn tier_filter_label(filter: TierFilter) -> &'static str {
    match filter {
        TierFilter::All => "all",
        TierFilter::Basic => "basic",
        TierFilter::S => "s",
        TierFilter::Mega => "mega",
    }
}

pub fn format_markdown(report: &SimulationReport) -> String {
    let mut out = String::new();
    let _ = writeln!(
        out,
        "# Pokiwar Balance Simulation Report (seed={}, tier={}, games_per_pair={})\n",
        report.seed,
        tier_filter_label(report.tier_filter),
        report.games_per_pair
    );

    let _ = writeln!(out, "## 1. Tỉ lệ thắng từng Pet theo bậc");
    for tier in &report.tiers {
        let _ = writeln!(out, "\n### Bậc `{}`", tier.tier.as_str());
        let _ = writeln!(
            out,
            "| Pet ID | Tên | Hệ | Thắng | Thua | Hòa | Trận | Winrate |"
        );
        let _ = writeln!(out, "|---|---|---|---:|---:|---:|---:|---:|");
        for pet in &tier.pets {
            let _ = writeln!(
                out,
                "| `{}` | {} | {} | {} | {} | {} | {} | {:.1}% |",
                pet.pet_id,
                pet.name,
                element_label(pet.element),
                pet.wins,
                pet.losses,
                pet.draws,
                pet.games,
                pet.winrate_pct
            );
        }
    }

    let _ = writeln!(
        out,
        "\n## 2. Ma trận tỉ lệ thắng 5 hệ Ngũ Hành (Hàng thắng Cột)"
    );
    let _ = writeln!(
        out,
        "| Hệ \\ Đối thủ | Metal | Wood | Water | Fire | Earth | Tổng Winrate |"
    );
    let _ = writeln!(out, "|---|---:|---:|---:|---:|---:|---:|");
    for (row_idx, &attacker) in ELEMENTS_ORDER.iter().enumerate() {
        let _ = write!(out, "| **{}** |", element_label(attacker));
        for &defender in &ELEMENTS_ORDER {
            if attacker == defender {
                let _ = write!(out, " — |");
            } else {
                let cell = report
                    .element_matrix
                    .cells
                    .iter()
                    .find(|c| c.attacker == attacker && c.defender == defender)
                    .expect("5x5 cell exists");
                let _ = write!(
                    out,
                    " {:.1}% ({}/{}) |",
                    cell.winrate_pct, cell.wins, cell.games
                );
            }
        }
        let total = &report.element_matrix.totals[row_idx];
        let _ = writeln!(
            out,
            " **{:.1}%** ({}/{}) |",
            total.winrate_pct, total.wins, total.games
        );
    }

    let _ = writeln!(
        out,
        "\n## 3. Thống kê kích hoạt & tỉ lệ thắng Thẻ Bài Ultimate (S+)"
    );
    let _ = writeln!(
        out,
        "| Card ID | Tên | Hệ | Bậc | Lần bật | Trận dùng | Thắng khi dùng | Winrate khi dùng |"
    );
    let _ = writeln!(out, "|---|---|---|---|---:|---:|---:|---:|");
    for card in &report.cards {
        let el = card.element.map_or("Chung", element_label);
        let _ = writeln!(
            out,
            "| `{}` | {} | {} | `{}` | {} | {} | {} | {:.1}% |",
            card.card_id,
            card.name,
            el,
            card.pet_tier.as_str(),
            card.activations,
            card.matches_used,
            card.wins_when_used,
            card.winrate_when_used_pct
        );
    }

    let _ = writeln!(out, "\n## 4. Thống kê kích hoạt Kỹ năng Nộ (Tất cả bậc)");
    let _ = writeln!(
        out,
        "| Skill ID | Tên | Hệ | Bậc | Lần bật | Trận dùng | Thắng khi dùng | Winrate khi dùng |"
    );
    let _ = writeln!(out, "|---|---|---|---|---:|---:|---:|---:|");
    for skill in &report.rage_skills {
        let _ = writeln!(
            out,
            "| `{}` | {} | {} | `{}` | {} | {} | {} | {:.1}% |",
            skill.skill_id,
            skill.name,
            element_label(skill.element),
            skill.pet_tier.as_str(),
            skill.activations,
            skill.matches_used,
            skill.wins_when_used,
            skill.winrate_when_used_pct
        );
    }

    let s = &report.summary;
    let _ = writeln!(out, "\n## 5. Tổng quan nhịp trận & lượt đi đầu");
    let _ = writeln!(out, "- Tổng số trận: **{}**", s.total_matches);
    let _ = writeln!(out, "- Độ dài trung bình: **{:.2} lượt**", s.avg_turns);
    let _ = writeln!(
        out,
        "- Tỉ lệ thắng người đi trước (`first_actor`): **{:.1}%** ({} thắng / {} thua / {} hòa)",
        s.first_actor_winrate_pct, s.first_actor_wins, s.first_actor_losses, s.first_actor_draws
    );
    let _ = writeln!(
        out,
        "- Kết thúc trận: `Knockout` **{}** ({:.1}%) · `TurnLimit` **{}** ({:.1}%) · `Draw` **{}**",
        s.knockout_matches, s.knockout_pct, s.turn_limit_matches, s.turn_limit_pct, s.draw_matches
    );

    let _ = writeln!(out, "\n## 6. Cảnh báo cân bằng tự động (Balance Flags)");
    if report.balance_flags.is_empty() {
        let _ = writeln!(
            out,
            "- Không có cảnh báo cân bằng nào (tất cả Pet trong 38%–62%, TurnLimit <= 10%, không có thẻ bị bỏ không)."
        );
    } else {
        for flag in &report.balance_flags {
            let _ = writeln!(out, "- **[{:?}]** {}", flag.kind, flag.message);
        }
    }

    out
}

pub fn format_json(report: &SimulationReport) -> Result<String, serde_json::Error> {
    serde_json::to_string_pretty(report)
}
