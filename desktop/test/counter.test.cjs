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

test('floor placement, advance, snacks, pause and mixed settlement survive offline play',()=>{
  const {dashboard:d,cache,send}=setup();
  cache.lease={payload:JSON.stringify({protocol:2})};
  d.admin.permissions.push('floor_plan:edit');
  d.products[0].pricePaise=1000;
  d.products[0].name='Water';
  d.openShift={id:'shift'};
  send('floor-plan',0,{floorPlan:{elements:[]},stationPlacements:[{stationId:'ps5',floorX:18,floorY:22,isPlacedOnFloor:true}]});
  assert.equal(d.stations[0].floorX,18);
  const start=send('sessions/start',0,{stationId:'ps5',advancePayments:[{method:'cash',amountPaise:5000}]});
  send('sessions/'+start.id+'/extras',3,{productId:'water',quantity:2});
  send('sessions/'+start.id+'/pause',5);
  send('sessions/'+start.id+'/resume',10);
  const {billingSlip:b}=send('sessions/'+start.id+'/stop',35);
  assert.equal(b.totalPaise,16520);
  assert.equal(b.paidPaise,5000);
  assert.equal(d.products[0].stockQty,1);
  const paid=send('slips/'+b.id+'/settle',36,{paymentMethod:'upi'});
  assert.equal(paid.paymentStatus,'paid');
  assert.equal(paid.paymentMethod,'split');
  assert.deepEqual(paid.payments.map(p=>p.amountPaise),[5000,11520]);
  assert.equal(d.openShift.currentCashPaise,5000);
  assert.equal(d.openShift.totalUpiPaise,11520);
});

test('offline drawer handover, product creation, customer, passes and bookings',()=>{
  const {dashboard:d,cache,send}=setup();
  cache.lease={payload:JSON.stringify({protocol:2})};
  d.admin.permissions.push('player:manage','booking:operate');
  const drawer=send('shifts/open',0,{startingCashPaise:5000});
  send('shifts/'+drawer.id+'/cash-movement',1,{type:'cash_out',amountPaise:1000,reason:'Delivery'});
  assert.throws(()=>send('shifts/'+drawer.id+'/close',2,{countedCashPaise:3000}));
  const {closed}=send('shifts/'+drawer.id+'/close',3,{countedCashPaise:4000});
  assert.equal(closed.cashDiffPaise,0);
  assert.equal(d.openShift,null);
  const product=send('inventory/products',4,{name:'Soda',stockQty:3,pricePaise:1250});
  assert.equal(d.products.at(-1).id,product.id);
  const customer=send('players',5,{name:'Test',phone:'123'});
  assert.throws(()=>send('players',6,{name:'Duplicate',phone:'123'}));
  const pass=send('passes',7,{customerId:customer.id,name:'Visits',totalUnits:2});
  send('passes/'+pass.id+'/redeem',8,{units:2});
  assert.equal(pass.status,'exhausted');
  assert.throws(()=>send('passes/'+pass.id+'/redeem',9,{units:1}));
  const booking={customerName:'Test',stationId:'ps5',startTime:'2026-12-15T10:00Z',endTime:'2026-12-15T11:00Z'};
  const saved=send('bookings',10,booking);
  assert.throws(()=>send('bookings',11,booking));
  send('bookings/'+saved.id+'/status',12,{status:'cancelled'});
  assert.equal(saved.status,'cancelled');
});

test('shop sales and group bills keep each partial payment and deduct stock once',()=>{
  const {dashboard:d,cache,send}=setup();
  cache.lease={payload:JSON.stringify({protocol:2})};
  Object.assign(d.products[0],{name:'Water',pricePaise:1050});
  const buy=()=>send('pos/shop-sale',0,{items:[{productId:'water',quantity:1}]});
  const first=buy(),second=buy();
  send('bills/'+first.id+'/payments',1,{payments:[{method:'cash',amountPaise:500}]});
  const group=send('pos/group-bill',2,{billIds:[first.id,second.id]});
  assert.equal(group.paidPaise,500);
  assert.equal(d.billingSlips.length,1);
  const receipt=send('slips/'+group.id+'/settle',3,{paymentMethod:'card'});
  assert.equal(receipt.totalPaise,2478);
  assert.deepEqual(receipt.payments.map(x=>x.amountPaise),[500,1978]);
  assert.throws(()=>send('slips/'+group.id+'/settle',4,{paymentMethod:'cash'}));
  assert.equal(d.products[0].stockQty,1);
});

test('preview has no side effects and transfers at the same rate keep one minimum',()=>{
  const {dashboard:d,cache,send}=setup();
  cache.lease={payload:JSON.stringify({protocol:2})};
  d.stations.push({...d.stations[0],id:'second',name:'PS5 B'});
  const start=send('sessions/start',0,{stationId:'ps5'});
  const route='sessions/'+start.id+'/transfer';
  assert.equal(send(route,4,{targetStationId:'second',previewOnly:true}).newHourlyPaise,20000);
  assert.equal(d.stations[1].status,'ready');
  send(route,5,{targetStationId:'second'});
  assert.equal(d.stations[0].status,'ready');
  assert.equal(d.stations[1].sessions[0].rateSegments.length,1);
  const ended=send('sessions/'+start.id+'/stop',10);
  assert.equal(ended.billingSlip.totalPaise,14160);
});

test('offline discounts and refunds require a manager and preserve drawer balance',()=>{
  const {dashboard:d,cache,send}=setup();
  cache.lease={payload:JSON.stringify({protocol:2})};
  d.openShift={id:'shift'};
  Object.assign(d.products[0],{name:'Water',pricePaise:1000});
  const bill=send('pos/shop-sale',0,{items:[{productId:'water',quantity:1}]});
  const path='bills/'+bill.id;
  const discount={discountPaise:100,reason:'Promo'};
  assert.throws(()=>send(path+'/discount',1,discount));
  d.admin.canonicalRole='OWNER';
  assert.equal(send(path+'/discount',2,discount).totalPaise,1062);
  send('slips/'+bill.id+'/settle',3,{paymentMethod:'cash'});
  send(path+'/refund',4,{method:'cash',amountPaise:62,reason:'Correction'});
  assert.equal(d.openShift.expectedCashPaise,1000);
  assert.throws(()=>send(path+'/refund',5,{method:'cash',amountPaise:1062,reason:'Duplicate'}));
});
