use crate::ServerError;
use pokiwar_progression::{
    CampaignsFile, CardsFile, LoadoutsFile, PetsFile, ProgressionCatalog, ProgressionFile,
    SkillsFile,
};
use serde::Deserialize;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Catalog {
    pets_file: PetsFile,
    cards_file: CardsFile,
    skills_file: SkillsFile,
    loadouts_file: LoadoutsFile,
    campaigns_file: CampaignsFile,
    progression_file: ProgressionFile,
}

pub fn decode(raw: &str) -> Result<ProgressionCatalog, ServerError> {
    let doc: Catalog =
        serde_json::from_str(raw).map_err(|e| ServerError::BadRequest(e.to_string()))?;
    Ok(ProgressionCatalog::from_parts(
        doc.pets_file,
        doc.cards_file,
        doc.skills_file,
        doc.loadouts_file,
        doc.campaigns_file,
        doc.progression_file,
    )?)
}
