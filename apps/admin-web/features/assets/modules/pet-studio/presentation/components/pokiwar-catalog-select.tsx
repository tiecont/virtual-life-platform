import type { PokiwarStudioPet } from '../helpers/pokiwar-catalog';

const elements = { metal: 'Kim', wood: 'Mộc', water: 'Thủy', fire: 'Hỏa', earth: 'Thổ' } as const;

export default function PokiwarCatalogSelect({ pets, selected, disabled, onSelect }: {
  pets: readonly PokiwarStudioPet[];
  selected: PokiwarStudioPet | null;
  disabled: boolean;
  onSelect: (pet: PokiwarStudioPet) => void;
}) {
  return (
    <label className="sop-inline-label" htmlFor="pokiwar-catalog-pet">
      <span>Nạp từ Catalog Pokiwar ({pets.length} Pet)</span>
      <select id="pokiwar-catalog-pet" className="aetheria-field" disabled={disabled} value={selected?.id ?? ''}
        onChange={(event) => {
          const entry = pets.find(({ id }) => id === event.target.value);
          if (entry) onSelect(entry);
        }}>
        <option value="" disabled>Chọn Pet sản xuất</option>
        {Object.entries(elements).map(([element, label]) => (
          <optgroup key={element} label={label}>
            {pets.filter((pet) => pet.element === element).map((pet) => (
              <option key={pet.id} value={pet.id}>{pet.rank}{pet.form ? ' · Dạng ' + pet.form : ''} · {pet.name} ({pet.id}) · {pet.rig_archetype}</option>
            ))}
          </optgroup>
        ))}
      </select>
      {selected?.ultimate && (
        <span>
          <strong>{selected.name} · Tuyệt kỹ Ultimate · {selected.ultimate.name}</strong>
          <br />{selected.ultimate.description}
          <br />{selected.ultimate.ends_turn ? 'Kết thúc lượt' : 'Giữ lượt'} · Bậc {selected.rank} · Dạng {selected.form} (3 dạng tiến hóa)
        </span>
      )}
    </label>
  );
}
