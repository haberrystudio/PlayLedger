import { StationsService } from './stations.service';

function fixture() {
  const saved: any[] = [];
  const db = {
    station: {
      findFirst: ({ where }: any) => saved.find(row => row.venueId === where.venueId && row.name.toLowerCase() === where.name.equals.toLowerCase()),
      create: ({ data }: any) => { saved.push(data); return data; },
      count: () => saved.length,
      findMany: () => structuredClone(saved),
    },
    venue: { update: jest.fn() },
    $transaction: (run: any) => run(db),
  };
  return new StationsService(db as any, { assertPermission: jest.fn() } as any, { record: jest.fn() } as any);
}

const principal = { venueId: 'test' } as any;
const station = { name: 'Pool 1', stationType: 'Pool', halfHourRateInr: 3.30, hourlyRateInr: 10.40 };

it('reads exact station prices after saving and rejects duplicate names', async () => {
  const service = fixture();
  await service.createStation(station, principal);
  expect(await service.getStations(principal)).toMatchObject([{ hourlyRatePaise: 1040, halfHourRatePaise: 330 }]);
  await expect(service.createStation({ ...station, name: ' pool   1 ' }, principal)).rejects.toThrow('already');
});

it.each([0, -1, 1.001, 1000001, Infinity, NaN])('rejects invalid rate %s', async hourlyRateInr => {
  await expect(fixture().createStation({ ...station, hourlyRateInr }, principal)).rejects.toThrow();
});

it.each(['', '!!!', 'a'.repeat(51), '<script>'])('rejects invalid station names', async name => {
  await expect(fixture().createStation({ ...station, name }, principal)).rejects.toThrow();
});

it('rejects invalid player rows instead of silently dropping them', async () => {
  await expect(fixture().createStation({ ...station, playerPriceTable: { '2': { half: 0, hour: 1200 } } }, principal)).rejects.toThrow();
});
