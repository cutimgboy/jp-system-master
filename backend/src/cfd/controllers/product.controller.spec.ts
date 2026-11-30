import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import { FindOperator } from 'typeorm';
import { QuoteService } from '../../quote/quote.service';
import { CryptoInfoEntity } from '../entities/crypto-info.entity';
import { HotTradeConfigEntity } from '../entities/hot-trade-config.entity';
import { ProductEntity } from '../entities/product.entity';
import { StockInfoEntity } from '../entities/stock-info.entity';
import { TradingSettingsEntity } from '../entities/trading-settings.entity';
import { ProductService } from '../services/product.service';
import { ProductController } from './product.controller';

describe('Product quote routes', () => {
  let app: INestApplication;
  const products = [
    { code: 'US500', tradeCode: 'US500', type: '指数', nameEn: 'US 500', isActive: true, basePrice: 5000 },
    { code: 'BTC', tradeCode: 'BTCUSDT', type: 'Crypto', nameEn: 'Bitcoin', isActive: true, basePrice: 90000 },
    { code: 'AAPL', tradeCode: 'AAPL.US', type: '股票', nameEn: 'Apple', isActive: true, basePrice: 200 },
  ];
  const timestamp = 1795272000123;
  const snapshots = new Map([
    ['BTC', { code: 'BTC', realtime_price: 12345.67, buy_price: 12347.67, sale_price: 12343.67, open: 12000, high: 12400, low: 11950, volume: 42, tick_time: String(timestamp) }],
    ['AAPL', { code: 'AAPL', realtime_price: 189.42, buy_price: 189.62, sale_price: 189.22, open: 189, high: 190, low: 188, volume: 17, tick_time: String(timestamp) }],
  ]);

  beforeAll(async () => {
    type Where = Partial<Record<keyof (typeof products)[number], unknown>>;
    const match = (product: (typeof products)[number], where: Where) =>
      Object.entries(where).every(([key, value]) => {
        const field = product[key as keyof typeof product];
        if (value instanceof FindOperator) return value.value.includes(field);
        return value === undefined || value === field;
      });
    const find = ({ where }: { where: Where | Where[] }) =>
      products.filter((product) => [where].flat().some((filter) => match(product, filter)));

    const module = await Test.createTestingModule({
      controllers: [ProductController],
      providers: [
        ProductService,
        { provide: getRepositoryToken(ProductEntity), useValue: { find, findOne: (options) => find(options)[0] ?? null } },
        { provide: getRepositoryToken(TradingSettingsEntity), useValue: {} },
        { provide: getRepositoryToken(HotTradeConfigEntity), useValue: {} },
        { provide: getRepositoryToken(StockInfoEntity), useValue: {} },
        { provide: getRepositoryToken(CryptoInfoEntity), useValue: {} },
        {
          provide: QuoteService,
          useValue: {
            getLatestQuotes: async (codes: string[]) =>
              new Map(Array.from(snapshots).filter(([code]) => codes.includes(code))),
          },
        },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('uses the path symbol, even when a conflicting query symbol is supplied', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/products/BTC/quote?code=US500')
      .expect(200);

    expect(response.body.data.code).toBe('BTC');
  });

  it('returns the same tick and execution prices on the list and single-product routes', async () => {
    const list = await request(app.getHttpServer())
      .get('/api/products/quotes?type=Crypto')
      .expect(200);
    const single = await request(app.getHttpServer())
      .get('/api/products/BTCUSDT/quote')
      .expect(200);

    expect(list.body.data).toEqual([
      expect.objectContaining({
        code: 'BTC', price: 12345.67, bidPrice: 12343.67, askPrice: 12347.67,
        timestamp, volume: 42, open: 12000, high: 12400, low: 11950,
      }),
    ]);
    expect(single.body.data).toEqual(list.body.data[0]);
  });

  it('filters by product and provider symbols and omits products without a quote', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/products/quotes?codes=BTC,AAPL.US,US500')
      .expect(200);
    expect(response.body.data.map((quote) => quote.code)).toEqual(['BTC', 'AAPL']);

    const unknown = await request(app.getHttpServer())
      .get('/api/products/UNKNOWN/quote')
      .expect(200);
    expect(unknown.body).toEqual(expect.objectContaining({ code: 404, data: null }));
  });
});
