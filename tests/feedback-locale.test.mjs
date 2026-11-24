import {test} from 'node:test';
import assert from 'node:assert/strict';
import {GAMES} from '../site/catalogue.js';
import {GAME_PAGE_TRANSLATIONS,gamePageLanguages,gamePageLocale} from '../site/arcade-game-locales.js';
import {translate} from '../site/arcade-locale.js';
import {footerHTML} from '../site/arcade-ui.js';

test('game-page languages require translated instructions and keep unsupported languages out',()=>{
  for(const game of GAMES){
    for(const code of gamePageLanguages(game.slug).filter(code=>code!=='en')){
      const copy=GAME_PAGE_TRANSLATIONS[game.slug][code];
      for(const key of ['blurb','about','content','tips','guide']) assert.ok(copy[key]?.trim(),game.slug+': '+key);
      assert.equal(copy.controls.length,game.controls.length);
      for(const tag of [game.cat,...game.tags]) assert.ok(copy.tags[tag],game.slug+': '+tag);
    }
  }
  assert.deepEqual(gamePageLanguages('curveball'),['en','es']);
  assert.equal(gamePageLocale('curveball','es'),'es');
  assert.equal(gamePageLocale('ironsight','es'),'en');
  assert.equal(gamePageLocale('curveball','id'),'en');
});

test('Spanish rating and save actions describe both states and accessible stars',()=>{
  assert.equal(translate('rateGame',{game:'CURVEBALL'},'es'),'Valora CURVEBALL');
  assert.equal(translate('ratingStars',{count:5},'es'),'5 estrellas');
  assert.equal(translate('addFavourite',{},'es'),'Añadir a favoritos');
  assert.equal(translate('favourite',{},'es'),'Favorito');
  assert.match(translate('ratingMineLocal',{stars:4},'es'),/4.*guardado/);
  assert.match(translate('pageLanguages',{languages:'English'},'es'),/English.*idioma/);
});

test('the shared footer uses the current catalogue count',()=>{
  assert.match(footerHTML(),new RegExp('data-game-count>'+GAMES.length+' browser games'));
  assert.doesNotMatch(footerHTML(),/>26 browser games/);
});
