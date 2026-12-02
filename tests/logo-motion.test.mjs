import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const source = await readFile(new URL('../lib/logoMotion.js', import.meta.url), 'utf8');
const { createLogoTiltFilter, createLogoMotionController, LOGO_TILT } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const sample = (beta, gamma, orientation = 0) => ({ rotation: { beta, gamma }, orientation });

test('Calibra al sostener el teléfono, filtra ruido, limita la inclinación y recalibra al rotar la pantalla', () => {
  const filter = createLogoTiltFilter();
  assert.equal(filter({ rotation: { beta: NaN, gamma: 0 } }), null);
  assert.deepEqual(filter(sample(1, 0.2)), {x:0,y:0});
  const tilt = filter(sample(1.4, 0.6));
  assert.ok(tilt.x < 0 && tilt.x > -LOGO_TILT.maxX);
  assert.ok(tilt.y > 0 && tilt.y < LOGO_TILT.maxY);
  for(let i=0;i<200;i++) {
    const value = filter(sample(-2, 3));
    assert.ok(Math.abs(value.x)<=LOGO_TILT.maxX && Math.abs(value.y)<=LOGO_TILT.maxY);
  }
  assert.deepEqual(filter(sample(1, 0, 90)), {x:0,y:0});
});
test('Cruzar el límite de ángulos no provoca un giro completo', () => {
  const filter = createLogoTiltFilter();
  filter(sample(0, Math.PI-0.01));
  assert.ok(Math.abs(filter(sample(0,-Math.PI+0.01)).y) < 1);
});
function fixture({ granted = true, available = true } = {}) {
  let listener;
  let removed=0, asked=0, reads=0;
  const sensor = {
    isAvailableAsync:async()=>available,
    getPermissionsAsync:async()=>({granted,status:granted?'granted':'undetermined',canAskAgain:true}),
    requestPermissionsAsync:async()=>{asked++;return{granted:true,status:'granted'};},
    setUpdateInterval:interval=>assert.equal(interval,33),
    addListener:callback=>{reads++;listener=callback;return{remove(){removed++;}};},
  };
  const values=[];
  return {sensor,values,controller:createLogoMotionController(sensor,value=>values.push(value)),
    sample:value=>listener?.(value),counts:()=>({removed,asked,reads})};
}
test('Solo pide permiso con una interacción y desmontar elimina la suscripción y las lecturas tardías', async () => {
  const f=fixture({granted:false});
  assert.equal(await f.controller.start(),'undetermined');
  assert.deepEqual(f.counts(),{removed:0,asked:0,reads:0});
  assert.equal(await f.controller.start({askPermission:true}),'granted');
  f.sample(sample(0,0));f.sample(sample(0.2,0.3));
  assert.ok(f.values.at(-1).y > 0);
  f.controller.stop();
  const count=f.values.length;
  f.sample(sample(1,1));
  assert.equal(f.values.length,count);
  assert.deepEqual(f.counts(),{removed:1,asked:1,reads:1});
  assert.deepEqual(f.values.at(-1),{x:0,y:0});
});
test('No crea listeners sin sensor disponible ni tras cancelarse una comprobación asíncrona', async () => {
  const unavailable=fixture({available:false});
  assert.equal(await unavailable.controller.start(),'unavailable');
  assert.equal(unavailable.counts().reads,0);
  const f=fixture();
  let finish;
  f.sensor.isAvailableAsync=()=>new Promise(resolve=>{finish=resolve;});
  const pending=f.controller.start();
  f.controller.stop();finish(true);
  assert.equal(await pending,'cancelled');
  assert.equal(f.counts().reads,0);
});
test('Reactivar o recentrar nunca acumula listeners', async () => {
  const f=fixture();
  await f.controller.start();await f.controller.start();
  assert.deepEqual(f.counts(),{removed:1,asked:0,reads:2});
  f.controller.stop();
  assert.equal(f.counts().removed,2);
});
