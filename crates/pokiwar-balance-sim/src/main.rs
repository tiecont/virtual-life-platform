use std::{env, path::PathBuf, process};

use pokiwar_balance_sim::{
    Catalog, PetRank, RankFilter, SimOptions, default_catalog_dir, format_json, format_markdown,
    run_simulation,
};

#[derive(Clone, Copy, Eq, PartialEq)]
enum OutputFormat {
    Markdown,
    Json,
}

struct CliArgs {
    rank: RankFilter,
    form: Option<u8>,
    games_per_pair: u32,
    seed: u64,
    format: OutputFormat,
    catalog_dir: PathBuf,
}

fn parse_rank_filter(val: &str) -> Result<RankFilter, String> {
    if val.eq_ignore_ascii_case("all") {
        return Ok(RankFilter::All);
    }
    PetRank::from_str_normalized(val)
        .map(RankFilter::Rank)
        .ok_or_else(|| format!("invalid rank filter: {val}"))
}

fn parse_args() -> Result<CliArgs, String> {
    let mut rank = RankFilter::All;
    let mut form: Option<u8> = None;
    let mut games_per_pair: u32 = 20;
    let mut seed: u64 = 2026;
    let mut format = OutputFormat::Markdown;
    let mut catalog_dir = default_catalog_dir();

    let mut args = env::args().skip(1);
    while let Some(flag) = args.next() {
        match flag.as_str() {
            "--help" | "-h" => {
                return Err(
                    "Usage: pokiwar-balance-sim [--rank|--tier all|D|C|B|A|S|legendary|mega|mega_s|galaxy|titan|ancient] [--form all|1|2|3] [--games-per-pair N] [--seed U64] [--format markdown|json] [--catalog-dir PATH]"
                        .to_string(),
                );
            }
            "--rank" | "--tier" => {
                let val = args.next().ok_or("--rank/--tier requires a value")?;
                rank = parse_rank_filter(&val)?;
            }
            "--form" => {
                let val = args.next().ok_or("--form requires a value")?;
                form = match val.as_str() {
                    "all" => None,
                    "1" => Some(1),
                    "2" => Some(2),
                    "3" => Some(3),
                    _ => return Err(format!("invalid --form: {val}")),
                };
            }
            "--games-per-pair" => {
                let val = args.next().ok_or("--games-per-pair requires a value")?;
                games_per_pair = val
                    .parse::<u32>()
                    .map_err(|_| format!("invalid --games-per-pair: {val}"))?;
                if games_per_pair == 0 {
                    return Err("--games-per-pair must be >= 1".to_string());
                }
            }
            "--seed" => {
                let val = args.next().ok_or("--seed requires a value")?;
                seed = val
                    .parse::<u64>()
                    .map_err(|_| format!("invalid --seed: {val}"))?;
            }
            "--format" => {
                let val = args.next().ok_or("--format requires a value")?;
                format = match val.as_str() {
                    "markdown" | "md" => OutputFormat::Markdown,
                    "json" => OutputFormat::Json,
                    _ => return Err(format!("invalid --format: {val}")),
                };
            }
            "--catalog-dir" => {
                let val = args.next().ok_or("--catalog-dir requires a value")?;
                catalog_dir = PathBuf::from(val);
            }
            other => return Err(format!("unknown argument: {other}")),
        }
    }

    Ok(CliArgs {
        rank,
        form,
        games_per_pair,
        seed,
        format,
        catalog_dir,
    })
}

fn main() {
    let args = match parse_args() {
        Ok(parsed) => parsed,
        Err(message) => {
            eprintln!("{message}");
            process::exit(2);
        }
    };

    let catalog = match Catalog::load_from_dir(&args.catalog_dir) {
        Ok(loaded) => loaded,
        Err(err) => {
            eprintln!("Catalog validation error: {err}");
            process::exit(1);
        }
    };

    let report = match run_simulation(
        &catalog,
        SimOptions {
            rank: args.rank,
            form: args.form,
            games_per_pair: args.games_per_pair,
            seed: args.seed,
        },
    ) {
        Ok(rep) => rep,
        Err(err) => {
            eprintln!("Simulation error: {err}");
            process::exit(1);
        }
    };

    match args.format {
        OutputFormat::Markdown => println!("{}", format_markdown(&report)),
        OutputFormat::Json => match format_json(&report) {
            Ok(json) => println!("{json}"),
            Err(err) => {
                eprintln!("Failed to serialize report: {err}");
                process::exit(1);
            }
        },
    }
}
