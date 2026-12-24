import { PricingService } from './pricing.service';

function setup() {
  const updateMany = jest.fn().mockResolvedValue({ count: 2 });
  const prisma: any = {
    station: { updateMany },
    rateRule: { findMany: async () => [] },
    $transaction: (all: Promise<unknown>[]) => Promise.all(all),
  };
  const access: any = { assertAuthorizedManager: jest.fn(), resolveCenterPrincipal: async () => { throw new Error('none'); } };
  const pricing = new PricingService(prisma, access, { record: jest.fn() } as any);
  const principal: any = { venueId: 'v1', email: 'o@test.in', venue: { name: 'Test' } };
  return { access, updateMany, save: (gamePrices: unknown) => pricing.saveRateConfig({ gamePrices }, principal) };
}

describe('Saving the price list', () => {
  it('sets the price on every station of the game, in this center only', async () => {
    const { updateMany, save } = setup();
    await save([{ stationType: 'PS5', halfHourRatePaise: 6000, hourlyRatePaise: 10000, playerPriceTable: { '1': { half: 6000, hour: 10000 }, '2': { half: 10000, hour: 16000 } } }]);
    expect(updateMany).toHaveBeenCalledTimes(1);
    expect(updateMany.mock.calls[0][0]).toMatchObject({
      where: { venueId: 'v1', stationType: 'PS5' },
      data: { hourlyRatePaise: 10000, halfHourRateInr: 60, playerPriceTable: { '2': { half: 10000, hour: 16000 } } },
    });
  });

  it('refuses a missing price and saves nothing', async () => {
    const { updateMany, save } = setup();
    const good = { stationType: 'Pool', halfHourRatePaise: 9000, hourlyRatePaise: 17000 };
    await expect(save([good, { stationType: 'VR', halfHourRatePaise: 9900 }])).rejects.toThrow('every price for VR');
    await expect(save([{ ...good, playerPriceTable: { '2': { half: 10000, hour: 0 } } }])).rejects.toThrow('every price for Pool');
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('is only for managers', async () => {
    const { access, updateMany, save } = setup();
    access.assertAuthorizedManager.mockImplementation(() => { throw new Error('Managers only'); });
    await expect(save([])).rejects.toThrow('Managers only');
    expect(updateMany).not.toHaveBeenCalled();
  });
});
