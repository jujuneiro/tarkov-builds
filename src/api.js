const URL = 'https://api.tarkov.dev/graphql';

async function gql(query) {
  const res = await fetch(URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const json = await res.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors, null, 2));
  return json.data;
}

export async function loadWeaponsLive() {
  const data = await gql(`{
    items(type: gun, lang: ru) {
      id
      name
      shortName
      iconLink
      iconLinkFallback
      gridImageLink
      gridImageLinkFallback
      baseImageLink
      inspectImageLink
      image512pxLink
      image8xLink
      imageLink
      imageLinkFallback
      weight
      properties {
        ... on ItemPropertiesWeapon {
          caliber
          recoilVertical
          recoilHorizontal
          defaultErgonomics
          slots {
            id
            name
            nameId
            filters { allowedItems { id } }
          }
        }
      }
    }
  }`);
  return data.items;
}

export async function loadModsLive() {
  const data = await gql(`{
    items(type: mods, lang: ru) {
      id
      name
      shortName
      iconLink
      iconLinkFallback
      gridImageLink
      gridImageLinkFallback
      baseImageLink
      inspectImageLink
      image512pxLink
      image8xLink
      imageLink
      imageLinkFallback
      weight
      conflictingItems { id }
      properties {
        ... on ItemPropertiesWeaponMod {
          recoilModifier
          ergonomics
          slots {
            id
            name
            nameId
            filters { allowedItems { id } }
          }
        }
      }
    }
  }`);
  return data.items;
}

async function loadLocal(name) {
  const res = await fetch(`${import.meta.env.BASE_URL}data/${name}.json`);
  if (!res.ok) throw new Error('Нет файла data/' + name + '.json');
  return res.json();
}

export const loadWeapons = () => loadLocal('weapons');
export const loadMods = () => loadLocal('mods');

export const loadPresets = () => loadLocal('presets');
