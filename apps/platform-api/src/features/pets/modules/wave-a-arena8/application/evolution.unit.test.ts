import {describe,expect,it} from 'vitest';
import {evolutionCatalog} from './evolution';

const digest='a'.repeat(64);

describe('evolution catalog',()=>{
  it('projects the published forms without inventing values',()=>{
    const catalog=evolutionCatalog({pets:[
      {id:'fire-coalwhisk',element:'fire',catalog:{name:'Coalwhisk'},forms:[
        {id:'fire-coalwhisk-form-i',unlockLevel:20,healthPm:1060,attackPm:1080,defensePm:1040},
        {id:'fire-coalwhisk-form-ii',unlockLevel:40,healthPm:1150,attackPm:1200,defensePm:1100,
          skill:'fire-coalwhisk-ember-nova',signature:'fire-coalwhisk-ember-bastion'},
      ]},
      {id:'water-dewskip',element:'water',catalog:{name:'Dewskip'}},
    ]},digest);
    expect(catalog.configDigest).toBe(digest);
    expect(catalog.pets).toHaveLength(1);
    expect(catalog.pets[0].name).toBe('Coalwhisk');
    expect(catalog.pets[0].forms.map(form=>form.unlockLevel)).toEqual([20,40]);
    expect(catalog.pets[0].forms[1].healthPm).toBe(1150);
    expect(catalog.pets[0].forms[1].kit.skill).toBe('fire-coalwhisk-ember-nova');
    expect(catalog.pets[0].forms[1].kit.ultimate).toBeNull();
  });

  it('drops malformed forms and falls back to a neutral multiplier',()=>{
    const catalog=evolutionCatalog({pets:[
      {id:'fire-coalwhisk',element:'fire',forms:[
        {id:'ok-form',unlockLevel:20},
        {id:'BAD FORM',unlockLevel:40},
        {id:'bad-level',unlockLevel:1},
        {id:'bad-level-2',unlockLevel:101},
      ]},
    ]},digest);
    expect(catalog.pets[0].forms).toHaveLength(1);
    expect(catalog.pets[0].forms[0]).toMatchObject({id:'ok-form',healthPm:1_000,attackPm:1_000,defensePm:1_000});
    expect(catalog.pets[0].forms[0].kit).toEqual({guard:null,skill:null,signature:null,ultimate:null,fireZone:null});
  });

  it('returns an empty catalog for a bundle without forms',()=>{
    expect(evolutionCatalog({pets:[{id:'water-dewskip'}]},digest).pets).toEqual([]);
    expect(evolutionCatalog(null,digest).pets).toEqual([]);
  });
});
