import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../common/crypto/password';

const DEFAULT_BLR_FLOOR_PLAN = {
  width: 960,
  height: 580,
  gridSize: 20,
  elements: [
    { id: 'room-main', type: 'room', x: 20, y: 20, w: 920, h: 540, label: 'Main Gaming Hall', color: '#171923' },
    { id: 'zone-ps', type: 'zone', x: 40, y: 40, w: 440, h: 250, label: 'Console Lounge (PS5 & PS4)', color: '#ff5500' },
    { id: 'zone-cue', type: 'zone', x: 500, y: 40, w: 420, h: 250, label: 'Cue & Board Zone', color: '#3b82f6' },
    { id: 'zone-pc', type: 'zone', x: 40, y: 310, w: 620, h: 230, label: 'Esports PC Arena', color: '#10b981' },
    { id: 'desk-counter', type: 'desk', x: 690, y: 360, w: 220, h: 90, label: 'Reception & Counter', color: '#f59e0b' },
    { id: 'door-entry', type: 'door', x: 760, y: 552, w: 80, h: 12, label: 'Main Entrance', color: '#a1a1aa' },
  ],
};

const DEFAULT_DEL_FLOOR_PLAN = {
  width: 960,
  height: 580,
  gridSize: 20,
  elements: [
    { id: 'room-del', type: 'room', x: 20, y: 20, w: 920, h: 540, label: 'Delhi Arcade Floor', color: '#171923' },
    { id: 'zone-del-ps', type: 'zone', x: 40, y: 40, w: 420, h: 240, label: 'Console Pods', color: '#ff5500' },
    { id: 'zone-del-carrom', type: 'zone', x: 480, y: 40, w: 440, h: 240, label: 'Billiards & Carrom', color: '#3b82f6' },
    { id: 'desk-del', type: 'desk', x: 360, y: 430, w: 240, h: 80, label: 'Billing Counter', color: '#f59e0b' },
  ],
};

async function seedData() {
  const prisma = new PrismaClient();
  try {
    let orgApex = await prisma.organization.findUnique({ where: { slug: 'apex-gaming' } });
    let orgPixel = await prisma.organization.findUnique({ where: { slug: 'pixel-storm' } });

    if (!orgApex) {
      console.log('Seeding organizations, venues, devices, stations, and operations data...');

      orgApex = await prisma.organization.create({
        data: {
          slug: 'apex-gaming',
          name: 'Apex Gaming Centers Ltd',
          contactEmail: 'contact@apexgaming.in',
          ownerName: 'Vikram Malhotra',
          ownerEmail: 'vikram@apexgaming.in',
          status: 'active',
          subscription: {
            create: {
              plan: 'Pro Arcade',
              status: 'active',
              maxStations: 60,
              features: ['Windows Counter', 'Offline Sync Outbox', 'Split Tender', 'UPI Auto-Reconcile', 'Audit Export'],
              priceInr: 45000,
              renewsAt: new Date(Date.now() + 24 * 24 * 60 * 60 * 1000),
            },
          },
        },
      });
    }

    let venueBlr = await prisma.venue.findFirst({ where: { orgId: orgApex.id, name: { contains: 'Bengaluru' } } });
    if (!venueBlr) {
      venueBlr = await prisma.venue.create({
        data: {
          orgId: orgApex.id,
          name: 'Bengaluru Cyber Hub (Indiranagar)',
          address: '100ft Road, Indiranagar, Bengaluru, KA',
          phone: '+91 98450 11223',
          email: 'blr@apexgaming.in',
          timezone: 'Asia/Kolkata',
          openingTime: '10:00',
          closingTime: '23:30',
          billingRule: 'slab_30m',
          taxRatePercent: 0,
          floorPlan: DEFAULT_BLR_FLOOR_PLAN,
          status: 'active',
          openShift: true,
          stationCount: 12,
          lastSyncAt: new Date(Date.now() - 2 * 60 * 1000),
        },
      });
    } else if (!venueBlr.floorPlan) {
      await prisma.venue.update({
        where: { id: venueBlr.id },
        data: {
          phone: venueBlr.phone ?? '+91 98450 11223',
          email: venueBlr.email ?? 'blr@apexgaming.in',
          floorPlan: DEFAULT_BLR_FLOOR_PLAN,
        },
      });
    }

    let venueMum = await prisma.venue.findFirst({ where: { orgId: orgApex.id, name: { contains: 'Mumbai' } } });
    if (!venueMum) {
      venueMum = await prisma.venue.create({
        data: {
          orgId: orgApex.id,
          name: 'Mumbai Arena South (Bandra)',
          address: 'Hill Road, Bandra West, Mumbai, MH',
          phone: '+91 98200 44556',
          email: 'mum@apexgaming.in',
          timezone: 'Asia/Kolkata',
          status: 'active',
          openShift: true,
          stationCount: 10,
          lastSyncAt: new Date(Date.now() - 5 * 60 * 1000),
        },
      });
    }

    if (!orgPixel) {
      orgPixel = await prisma.organization.create({
        data: {
          slug: 'pixel-storm',
          name: 'Pixel Storm Esports Arena',
          contactEmail: 'operations@pixelstorm.io',
          ownerName: 'Arjun Das',
          ownerEmail: 'arjun@pixelstorm.io',
          status: 'trial',
          subscription: {
            create: {
              plan: 'Pilot',
              status: 'trial',
              maxStations: 15,
              features: ['Windows Counter', 'Basic Offline Buffer', 'Single Cashier'],
              priceInr: 15000,
              renewsAt: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
            },
          },
        },
      });
    }

    let venueDel = await prisma.venue.findFirst({ where: { orgId: orgPixel.id, name: { contains: 'Delhi' } } });
    if (!venueDel) {
      venueDel = await prisma.venue.create({
        data: {
          orgId: orgPixel.id,
          name: 'Delhi GameZone Arcade (Hauz Khas)',
          address: 'Aurobindo Marg, Hauz Khas, New Delhi, DL',
          phone: '+91 98111 77889',
          email: 'delhi@pixelstorm.io',
          timezone: 'Asia/Kolkata',
          floorPlan: DEFAULT_DEL_FLOOR_PLAN,
          status: 'active',
          openShift: true,
          stationCount: 6,
          lastSyncAt: new Date(Date.now() - 48 * 60 * 1000),
        },
      });
    } else if (!venueDel.floorPlan) {
      await prisma.venue.update({
        where: { id: venueDel.id },
        data: {
          phone: venueDel.phone ?? '+91 98111 77889',
          email: venueDel.email ?? 'delhi@pixelstorm.io',
          floorPlan: DEFAULT_DEL_FLOOR_PLAN,
        },
      });
    }

    // Center Admin accounts (idempotent)
    const centerAdminPass = await hashPassword('Center@225');
    const centerAdminsToSeed = [
      {
        orgId: orgApex.id,
        venueId: venueBlr.id,
        name: 'Rohan Sharma',
        email: 'blr.admin@apexgaming.in',
        role: 'center_admin',
      },
      {
        orgId: orgApex.id,
        venueId: venueMum.id,
        name: 'Priya Verma',
        email: 'mum.admin@apexgaming.in',
        role: 'center_admin',
      },
      {
        orgId: orgPixel.id,
        venueId: venueDel.id,
        name: 'Amit Nair',
        email: 'delhi.admin@pixelstorm.io',
        role: 'center_admin',
      },
    ];

    for (const ca of centerAdminsToSeed) {
      await prisma.centerAdmin.upsert({
        where: { email: ca.email },
        update: {},
        create: {
          ...ca,
          passwordHash: centerAdminPass,
          enabled: true,
        },
      });
    }

    // Devices
    const existingDevices = await prisma.device.count();
    if (existingDevices === 0) {
      await prisma.device.createMany({
        data: [
          {
            venueId: venueBlr.id,
            name: 'Main Counter Desk PC #1',
            machineId: 'WIN-BLR-CTR-01',
            deviceType: 'counter',
            appVersion: 'v1.2.4',
            status: 'healthy',
            lastHeartbeatAt: new Date(Date.now() - 45 * 1000),
            lastSyncStatus: 'ok',
          },
          {
            venueId: venueMum.id,
            name: 'Entrance Till Terminal',
            machineId: 'WIN-MUM-CTR-01',
            deviceType: 'counter',
            appVersion: 'v1.2.4',
            status: 'healthy',
            lastHeartbeatAt: new Date(Date.now() - 60 * 1000),
            lastSyncStatus: 'ok',
          },
          {
            venueId: venueDel.id,
            name: 'Counter Desk North',
            machineId: 'WIN-DEL-CTR-01',
            deviceType: 'counter',
            appVersion: 'v1.2.3',
            status: 'offline',
            lastHeartbeatAt: new Date(Date.now() - 52 * 60 * 1000),
            lastSyncStatus: 'unresolved_error',
            syncErrorMsg: 'Outbox event #1049 schema mismatch on offline batch replay. Transaction held.',
          },
        ],
      });
    }

    // Shifts
    const existingShifts = await prisma.shift.count();
    if (existingShifts === 0) {
      await prisma.shift.createMany({
        data: [
          {
            venueId: venueBlr.id,
            cashierName: 'Rohan Sharma',
            startingCash: 5000,
            currentCash: 16400,
            totalUpi: 38500,
            totalCard: 21200,
            status: 'open',
          },
          {
            venueId: venueMum.id,
            cashierName: 'Priya Verma',
            startingCash: 6000,
            currentCash: 18200,
            totalUpi: 44100,
            totalCard: 31000,
            status: 'open',
          },
          {
            venueId: venueDel.id,
            cashierName: 'Amit Nair',
            startingCash: 4000,
            currentCash: 9500,
            totalUpi: 18000,
            totalCard: 7500,
            status: 'open',
          },
        ],
      });
    }

    // Ensure Bengaluru has varied custom stations (PS5, PS4, Billiards, Carrom, PC) + floor positions
    const blrStationsCount = await prisma.station.count({ where: { venueId: venueBlr.id } });
    if (blrStationsCount === 0) {
      const blrCustomStations = [
        { name: 'PS5 Pod 01', stationType: 'PS5', hourlyRateInr: 240, halfHourRateInr: 140, specs: '4K 120Hz OLED • 2 DualSense', floorX: 60, floorY: 80, floorW: 120, floorH: 80, isPlacedOnFloor: true },
        { name: 'PS5 Pod 02', stationType: 'PS5', hourlyRateInr: 240, halfHourRateInr: 140, specs: '4K 120Hz OLED • 2 DualSense', floorX: 200, floorY: 80, floorW: 120, floorH: 80, isPlacedOnFloor: true },
        { name: 'PS4 Classic 01', stationType: 'PS4', hourlyRateInr: 160, halfHourRateInr: 90, specs: 'FHD TV • FIFA & Tekken Pack', floorX: 340, floorY: 80, floorW: 120, floorH: 80, isPlacedOnFloor: true },
        { name: 'Billiards Table 1', stationType: 'Billiards', hourlyRateInr: 360, halfHourRateInr: 200, specs: '8ft Championship Slate Table', floorX: 520, floorY: 80, floorW: 170, floorH: 100, isPlacedOnFloor: true },
        { name: 'Carrom Board A', stationType: 'Carrom', hourlyRateInr: 120, halfHourRateInr: 70, specs: 'Tournament Matte Board + Striker', floorX: 730, floorY: 80, floorW: 120, floorH: 90, isPlacedOnFloor: true },
        { name: 'PC Rig 01 (RTX 4080)', stationType: 'PC', hourlyRateInr: 200, halfHourRateInr: 120, specs: '240Hz • i7-14700K • RTX 4080', floorX: 60, floorY: 350, floorW: 110, floorH: 76, isPlacedOnFloor: true },
        { name: 'PC Rig 02 (RTX 4080)', stationType: 'PC', hourlyRateInr: 200, halfHourRateInr: 120, specs: '240Hz • i7-14700K • RTX 4080', floorX: 190, floorY: 350, floorW: 110, floorH: 76, isPlacedOnFloor: true },
        { name: 'PC Rig 03 (RTX 4080)', stationType: 'PC', hourlyRateInr: 200, halfHourRateInr: 120, specs: '240Hz • i7-14700K • RTX 4080', floorX: 320, floorY: 350, floorW: 110, floorH: 76, isPlacedOnFloor: true },
      ];
      for (let idx = 0; idx < blrCustomStations.length; idx++) {
        const stData = blrCustomStations[idx];
        const isActive = idx === 0 || idx === 3 || idx === 5;
        const st = await prisma.station.create({
          data: {
            venueId: venueBlr.id,
            ...stData,
            status: isActive ? 'occupied' : 'ready',
          },
        });
        if (isActive) {
          await prisma.session.create({
            data: {
              venueId: venueBlr.id,
              stationId: st.id,
              customerName: idx === 0 ? 'Kabir Mehta' : idx === 3 ? 'Siddharth & Team' : 'Player_101',
              startedAt: new Date(Date.now() - (22 + idx * 8) * 60 * 1000),
              durationMinutes: 60,
              hourlyRateInr: st.hourlyRateInr,
              halfHourRateInr: st.halfHourRateInr,
              rateAmount: st.hourlyRateInr,
              status: 'active',
            },
          });
        }
      }
      await prisma.venue.update({ where: { id: venueBlr.id }, data: { stationCount: blrCustomStations.length } });
    } else {
      // Backfill floor placements and rates on existing BLR stations if unset
      const blrStations = await prisma.station.findMany({ where: { venueId: venueBlr.id }, orderBy: { name: 'asc' } });
      for (let i = 0; i < blrStations.length; i++) {
        const s = blrStations[i];
        if (!s.isPlacedOnFloor) {
          await prisma.station.update({
            where: { id: s.id },
            data: {
              floorX: 60 + (i % 5) * 125,
              floorY: i < 5 ? 90 : 350,
              floorW: 110,
              floorH: 76,
              isPlacedOnFloor: true,
            },
          });
        }
      }
    }

    // Ensure Delhi has its own isolated stations (PS5 + Carrom)
    const delStationsCount = await prisma.station.count({ where: { venueId: venueDel.id } });
    if (delStationsCount === 0) {
      const delStations = [
        { name: 'Delhi PS5 Lounge 1', stationType: 'PS5', hourlyRateInr: 220, halfHourRateInr: 130, specs: 'PS5 + DualSense', floorX: 60, floorY: 80, floorW: 120, floorH: 80, isPlacedOnFloor: true },
        { name: 'Delhi Carrom 1', stationType: 'Carrom', hourlyRateInr: 100, halfHourRateInr: 60, specs: 'Sync Board', floorX: 520, floorY: 80, floorW: 120, floorH: 80, isPlacedOnFloor: true },
      ];
      for (const stData of delStations) {
        await prisma.station.create({
          data: {
            venueId: venueDel.id,
            ...stData,
            status: 'ready',
          },
        });
      }
      await prisma.venue.update({ where: { id: venueDel.id }, data: { stationCount: delStations.length } });
    }

    // Backfill venueId on any existing sessions missing venueId
    const orphanSessions = await prisma.session.findMany({
      where: { venueId: null },
      include: { station: { select: { venueId: true } } },
    });
    for (const os of orphanSessions) {
      await prisma.session.update({
        where: { id: os.id },
        data: { venueId: os.station.venueId },
      });
    }

    // Seed sample completed billing slips if none exist (gives real dashboard cashflow & receipts)
    const existingSlips = await prisma.billingSlip.count();
    if (existingSlips === 0) {
      const firstStation = await prisma.station.findFirst({ where: { venueId: venueBlr.id } });
      if (firstStation) {
        const sampleDates = [0, 3, 6, 10, 15, 22, 35, 65, 95];
        for (let i = 0; i < sampleDates.length; i++) {
          const daysAgo = sampleDates[i];
          const startedAt = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000 - 3600 * 1000);
          const endedAt = new Date(startedAt.getTime() + 50 * 60 * 1000);
          const pausedSec = i % 2 === 0 ? 600 : 0; // 10 mins paused on alternating slips
          const wallSec = 3000;
          const activeSec = wallSec - pausedSec;
          const totalInr = activeSec <= 1800 ? firstStation.halfHourRateInr : firstStation.hourlyRateInr;
          const session = await prisma.session.create({
            data: {
              venueId: venueBlr.id,
              stationId: firstStation.id,
              customerName: `Guest_${200 + i}`,
              startedAt,
              endedAt,
              totalPausedSeconds: pausedSec,
              activeSeconds: activeSec,
              durationMinutes: Math.round(activeSec / 60),
              hourlyRateInr: firstStation.hourlyRateInr,
              halfHourRateInr: firstStation.halfHourRateInr,
              rateAmount: firstStation.hourlyRateInr,
              billedAmountInr: totalInr,
              status: 'completed',
            },
          });
          await prisma.billingSlip.create({
            data: {
              slipNumber: `HB-BLR-${1001 + i}`,
              venueId: venueBlr.id,
              sessionId: session.id,
              stationName: firstStation.name,
              stationType: firstStation.stationType,
              customerName: session.customerName,
              startedAt,
              endedAt,
              wallSeconds: wallSec,
              pausedSeconds: pausedSec,
              activeSeconds: activeSec,
              hourlyRateInr: firstStation.hourlyRateInr,
              halfHourRateInr: firstStation.halfHourRateInr,
              billingRule: 'slab_30m',
              subtotalInr: totalInr,
              taxInr: 0,
              totalInr,
              paymentMethod: i % 3 === 0 ? 'upi' : i % 3 === 1 ? 'cash' : 'card',
              paymentStatus: 'paid',
              issuedBy: 'blr.admin@apexgaming.in',
              issuedAt: endedAt,
              paidAt: endedAt,
            },
          });
        }
      }
    }

    // Audit events
    const existingAudits = await prisma.auditEvent.count();
    if (existingAudits === 0) {
      await prisma.auditEvent.createMany({
        data: [
          {
            actorEmail: 'haberrydigital@gmail.com',
            actorRole: 'Super Admin',
            action: 'organization.provision',
            entityType: 'Organization',
            entityId: orgApex.id,
            details: 'Onboarded Apex Gaming Centers Ltd with Pro Arcade subscription.',
            reason: 'Signed 1-year franchise contract agreement.',
          },
          {
            actorEmail: 'haberrydigital@gmail.com',
            actorRole: 'Super Admin',
            action: 'subscription.quota_increase',
            entityType: 'Subscription',
            entityId: orgApex.id,
            details: 'Increased maximum station quota from 30 to 60 seats across venues.',
            reason: 'Client opened Mumbai Bandra location.',
          },
          {
            actorEmail: 'haberrydigital@gmail.com',
            actorRole: 'Super Admin',
            action: 'device.sync_override',
            entityType: 'Device',
            details: 'Investigated offline counter outbox event on WIN-DEL-CTR-01.',
            reason: 'Delhi counter reported network jitter during shift close.',
          },
        ],
      });
    }

    // Releases
    const existingReleases = await prisma.release.count();
    if (existingReleases === 0) {
      await prisma.release.createMany({
        data: [
          {
            channel: 'stable',
            version: 'v1.2.4',
            platform: 'windows_x64',
            downloadUrl: 'https://cdn.haberry.com/counter/HaberryCounter-Setup-1.2.4.exe',
            checksumSha256: '9f83c18b76689d021876523c9ffb8923a9e43f54817a8e7e834b6b1580214695',
            isPaused: false,
            releaseNotes: 'Fixed thermal receipt printer split-tender print queue; improved SQLite outbox batch commit speed.',
            eligibleCount: 14,
            updatedCount: 13,
          },
          {
            channel: 'pilot',
            version: 'v1.3.0-rc2',
            platform: 'windows_x64',
            downloadUrl: 'https://cdn.haberry.com/counter/HaberryCounter-Setup-1.3.0-rc2.exe',
            checksumSha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
            isPaused: false,
            releaseNotes: 'Pilot preview: Station Agent workstation lock controls, automatic Steam launch hook integration.',
            eligibleCount: 3,
            updatedCount: 2,
          },
        ],
      });
    }

    console.log('Seed finished successfully!');
  } finally {
    await prisma.$disconnect();
  }
}

seedData().catch((e) => {
  console.error(e);
  process.exit(1);
});

