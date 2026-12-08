use std::{env, path::PathBuf, process};

use pokiwar_balance_sim::{
    Catalog, SimOptions, TierFilter, default_catalog_dir, format_json, format_markdown,
    run_simulation,
};

#[derive(Clone, Copy, Eq, PartialEq)]
enum OutputFormat {
    Markdown,
    Json,
}

struct CliArgs {
    tier: TierFilter,
    games_per_pair: u32,
    seed: u64,
    format: OutputFormat,
    catalog_dir: PathBuf,
}

fn parse_args() -> Result<CliArgs, String> {
    let mut tier = TierFilter::All;
    let mut games_per_pair: u32 = 20;
    let mut seed: u64 = 2026;
    let mut format = OutputFormat::Markdown;
    let mut catalog_dir = default_catalog_dir();

    let mut args = env::args().skip(1);
    while let Some(flag) = args.next() {
        match flag.as_str() {
            "--help" | "-h" => {
                return Err(
                    "Usage: pokiwar-balance-sim [--tier all|basic|s|mega] [--games-per-pair N] [--seed U64] [--format markdown|json] [--catalog-dir PATH]"
                        .to_string(),
                );
            }
            "--tier" => {
                let val = args.next().ok_or("--tier requires a value")?;
                tier = match val.as_str() {
                    "all" => TierFilter::All,
                    "basic" => TierFilter::Basic,
                    "s" => TierFilter::S,
                    "mega" => TierFilter::Mega,
                    _ => return Err(format!("invalid --tier: {val}")),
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
        tier,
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
            tier: args.tier,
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
