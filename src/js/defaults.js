export const ACCENT_THEMES = [
  { id: 'tridy', name: 'Verde TRiDY', hex: '#AAFF01', soft: 'rgba(170, 255, 1, 0.14)', glow: 'rgba(170, 255, 1, 0.085)', ink: '#0E1502' },
  { id: 'emerald', name: 'Verde Bambu', hex: '#10B981', soft: 'rgba(16, 185, 129, 0.14)', glow: 'rgba(16, 185, 129, 0.08)', ink: '#041E15' },
  { id: 'cyan', name: 'Cian Técnico', hex: '#06B6D4', soft: 'rgba(6, 182, 212, 0.14)', glow: 'rgba(6, 182, 212, 0.08)', ink: '#041B20' },
  { id: 'amber', name: 'Ámbar Taller', hex: '#F59E0B', soft: 'rgba(245, 158, 11, 0.14)', glow: 'rgba(245, 158, 11, 0.08)', ink: '#221502' },
  { id: 'orange', name: 'Coral Maker', hex: '#F97316', soft: 'rgba(249, 115, 22, 0.14)', glow: 'rgba(249, 115, 22, 0.08)', ink: '#240E02' },
];

export const DEFAULT_BRAND = {
  name: 'TRiDY',
  tagline: 'Impresión 3D · @somostridy',
  whatsapp: '584124755165',
  instagram: '@somostridy',
  accentId: 'tridy',
  logoDataUrl: '', // Empty uses bundled TRiDY logo
  quoteFooter: 'Precios sujetos a cambios de material o tamaño. Tiempo de entrega sujeto a disponibilidad.',
  paymentDetails: `Pago móvil Jatniel
0412-4755165
24.648.014
Banesco

Binance: jallares@gmail.com`,
  workingCurrency: 'EUR',
  showVes: true,
  vesRate: 1014.43,
  vesLabel: 'Bs.',
  vesSource: 'eur_bcv', // 'eur_bcv' | 'usd_bcv' | 'usd_binance' | 'manual'
  vesRateUpdatedAt: '',
  publicMarginPct: 40,
  publicDisclaimer:
    'Precio base estimado. Puede subir o bajar según la revisión del modelo y el acuerdo con el responsable de ventas.',
  defaultElectricityRate: 0.12, // EUR per kWh
  defaultLaborRate: 5.0, // EUR per hour of active work
  defaultFailurePct: 8,
  defaultMarkupPct: 60,
  defaultPricingMode: 'markup', // 'markup' | 'margin'
  defaultRounding: '0.5', // 'none' | '0.5' | '1' | '5'
  defaultMinPrice: 2.0,
  defaultPurgeGrams: 0,
  defaultPrepMinutes: 15,
};

// PETG first as primary default; typical spool range €20–€30/kg (fully editable per spool and per quote)
export const DEFAULT_FILAMENTS = [
  { id: 'petg', name: 'PETG', type: 'PETG', color: '#AAFF01', pricePerKg: 24, spoolGrams: 1000 },
  { id: 'petg-20', name: 'PETG Económico', type: 'PETG', color: '#22C55E', pricePerKg: 20, spoolGrams: 1000 },
  { id: 'petg-hf', name: 'PETG Alta Vel. / Mate', type: 'PETG', color: '#84CC16', pricePerKg: 27, spoolGrams: 1000 },
  { id: 'petg-cf', name: 'PETG-CF / Técnico', type: 'PETG-CF', color: '#64748B', pricePerKg: 30, spoolGrams: 1000 },
  { id: 'pla-std', name: 'PLA Básico', type: 'PLA', color: '#94A3B8', pricePerKg: 20, spoolGrams: 1000 },
  { id: 'pla-matte', name: 'PLA Mate', type: 'PLA', color: '#CBD5E1', pricePerKg: 23, spoolGrams: 1000 },
  { id: 'pla-plus', name: 'PLA+', type: 'PLA+', color: '#38BDF8', pricePerKg: 24, spoolGrams: 1000 },
  { id: 'pla-silk', name: 'PLA Silk', type: 'PLA', color: '#F59E0B', pricePerKg: 28, spoolGrams: 1000 },
  { id: 'abs', name: 'ABS / ASA', type: 'ABS', color: '#F97316', pricePerKg: 28, spoolGrams: 1000 },
  { id: 'tpu', name: 'TPU Flexible', type: 'TPU', color: '#EC4899', pricePerKg: 30, spoolGrams: 1000 },
];

export const DEFAULT_PRINTERS = [
  {
    id: 'bambu-a1',
    name: 'Bambu Lab A1',
    watts: 150,
    price: 450,
    lifeHours: 3500,
    maintenancePerHour: 0.08,
  },
  {
    id: 'bambu-a1-mini',
    name: 'Bambu Lab A1 Mini',
    watts: 110,
    price: 290,
    lifeHours: 3000,
    maintenancePerHour: 0.06,
  },
  {
    id: 'bambu-p1s',
    name: 'Bambu Lab P1S',
    watts: 210,
    price: 750,
    lifeHours: 4500,
    maintenancePerHour: 0.12,
  },
  {
    id: 'bambu-x1c',
    name: 'Bambu Lab X1C',
    watts: 240,
    price: 1200,
    lifeHours: 5000,
    maintenancePerHour: 0.16,
  },
  {
    id: 'ender-3',
    name: 'Ender 3 / Clásica',
    watts: 140,
    price: 240,
    lifeHours: 2500,
    maintenancePerHour: 0.10,
  },
];

export const DEFAULT_DRAFT = {
  id: '',
  modelName: '',
  clientName: '',
  sourceUrl: '',
  sourceType: '',
  license: '',
  coverUrl: '',
  notes: '',
  quantity: 1,
  discountPct: 0,
  hours: 0,
  minutes: 0,
  platesCount: 1,
  printerId: 'bambu-a1',
  filaments: [
    { id: 'line-1', filamentId: 'petg', label: 'PETG', color: '#AAFF01', grams: 0, pricePerKg: 24 },
  ],
  purgeGrams: 0,
  electricityRate: 0.12,
  prepMinutes: 15,
  laborRate: 5.0,
  flatPostProcess: 0,
  extrasCost: 0,
  extrasNote: '',
  packageOptionIds: [],
  postProcessOptionIds: [],
  legacyExtrasCost: 0,
  failurePct: 8,
  pricingMode: 'markup',
  profitPct: 60,
  rounding: '0.5',
  minPrice: 2.0,
};
