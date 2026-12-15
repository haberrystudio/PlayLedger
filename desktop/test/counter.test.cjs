const test = require('node:test');
const assert = require('node:assert/strict');
const { project } = require('../gateway.cjs');
function setup() {
  const dashboard = {
    center: { id:'center', peakStartHour:17, peakEndHour:21, weekendMultiplierPct:125,
      peakMultiplierPct:110, billingRule:'slab_30m', taxRatePercent:18, pauseBillingMode:'exclude', graceMinutes:0 },
    admin: { email:'operator@example.com', permissions:['session:operate','billing:collect','shift:operate','inventory:manage'] },
    kpis:{todayRevenueInr:0}, activeSessions:[], recentSessions:[], billingSlips:[],
    products:[{id:'water',stockQty:3}],
    stations:[{id:'ps5',name:'PS5',stationType:'PS5',status:'ready',sessions:[],
      hourlyRatePaise:20000, halfHourRatePaise:12000, extraControllerPaise:5000,perPlayerPricing:false}]
  };
  const cache = { dashboard, queue:[] };
  let serial = 0;
  const send = (path, minutes, body={}) => project(cache,{ path, body, id:'e'+(++serial),
    at:new Date(Date.parse('2026-12-14T06:00:00Z') + minutes*60000).toISOString() });
  return { dashboard, cache, send };
}
test('walk-in, pause exclusion, tax, receipt and single cash settlement',()=>{
  const {dashboard,send} = setup();
  const s = send('sessions/start',0,{stationId:'ps5'});
  assert.equal(s.id,'e1');
  send('sessions/e1/pause',10);
  send('sessions/e1/resume',30);
  const {billingSlip:b} = send('sessions/e1/stop',50);
  assert.equal(b.activeSeconds,1800);
  assert.equal(b.totalPaise,14160);
  assert.equal(dashboard.stations[0].status,'ready');
  const settle = method => send('slips/'+b.id+'/settle',51,{paymentMethod:method});
  assert.throws(()=>settle('upi'));
  assert.equal(settle('cash').paidPaise,14160);
  assert.throws(()=>settle('cash'));
});
test('player pricing, concurrent start and invalid transitions',()=>{
  const {dashboard,send} = setup();
  dashboard.stations[0].playerPriceTable={'2':{hour:25000,half:14000}};
  send('sessions/start',0,{stationId:'ps5',playerCount:2});
  assert.throws(()=>send('sessions/start',0,{stationId:'ps5'}));
  assert.throws(()=>send('sessions/e1/resume',2));
  assert.equal(send('sessions/e1/stop',60).billingSlip.subtotalPaise,25000);
});
test('stock, cash expense and permission limits',()=>{
  const {dashboard,send,cache}=setup();
  const stock = qty => send('inventory/products/water/adjust',0,{movementType:'damaged',qty});
  assert.throws(()=>stock(4));
  assert.equal(stock(2).stockQty,1);
  send('expenses',0,{category:'Other',amountPaise:500});
  assert.equal(cache.expenses[0].amountPaise,500);
  dashboard.admin.permissions=['session:operate'];
  assert.throws(()=>stock(1));
  assert.throws(()=>send('staff',0));
});
