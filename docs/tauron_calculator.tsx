import React, { useState, useMemo } from 'react';
import { Settings, Zap, Calendar, Info, ChevronDown, ChevronUp, RotateCcw, Plus, Trash2, Sun, Snowflake, Moon, Briefcase, Coffee } from 'lucide-react';

// --- Types & Constants ---

type TariffTemplate = 'G11' | 'G12' | 'G12w' | 'G13' | 'G13S';

interface PriceConfig {
  g11: number;
  g12: { peak: number; offPeak: number; };
  g12w: { peak: number; offPeak: number; };
  g13: { morningPeak: number; afternoonPeak: number; offPeak: number; };
  tradeFee: number;
}

// Struktura dla G13S - pełna macierz cen
interface G13SConfig {
  winter: {
    workday: { peak: number; mid: number; rest: number };
    weekend: { peak: number; mid: number; rest: number };
  };
  summer: {
    workday: { peak: number; mid: number; rest: number };
    weekend: { peak: number; mid: number; rest: number };
  };
}

interface CustomTariff {
  id: string;
  name: string;
  template: TariffTemplate;
  prices: {
    p1: number; 
    p2?: number; 
    p3?: number; 
  };
  g13s?: G13SConfig;
  tradeFee: number;
}

// Ceny wyliczone na podstawie PDF (Sprzedaż Brutto 2026-2030 + Szac. Dystrybucja Brutto G13s)
// Dystrybucja przyjęta szacunkowo: Szczyt ~0.42, Środek ~0.25, Noc ~0.14 zł brutto
const DEFAULT_PRICES: PriceConfig = {
  g11: 1.05, // 0.71 (Energia) + ~0.34 (Dystr)
  g12: { 
    peak: 1.21,   // 0.79 (Energia) + 0.42 (Dystr)
    offPeak: 0.72 // 0.58 (Energia) + 0.14 (Dystr)
  },
  g12w: { 
    peak: 1.32,   // 0.90 (Energia) + 0.42 (Dystr)
    offPeak: 0.72 // 0.58 (Energia) + 0.14 (Dystr)
  },
  g13: { 
    morningPeak: 1.04,   // 0.68 (Energia) + 0.36 (Dystr)
    afternoonPeak: 1.52, // 1.10 (Energia) + 0.42 (Dystr)
    offPeak: 0.74        // 0.60 (Energia) + 0.14 (Dystr)
  },
  tradeFee: 31.50, // Z PDF "Nowa Energia"
};

// Ceny G13S wyliczone precyzyjnie z PDF "Tanie godziny" (Energia + Dystrybucja Brutto)
const DEFAULT_G13S: G13SConfig = {
  winter: {
    workday: { 
        peak: 1.54, // 1.1186 + 0.4182
        mid: 0.97,  // 0.7196 + 0.2460
        rest: 0.75  // 0.6150 + 0.1353
    },
    weekend: { 
        peak: 0.92, // 0.6711 + 0.2460 (Godziny szczytowe w weekend są tańsze)
        mid: 0.58,  // 0.4317 + 0.1476
        rest: 0.75  // 0.6150 + 0.1353
    },
  },
  summer: {
    workday: { 
        peak: 1.48, // 1.1186 + 0.3567
        mid: 0.65,  // 0.5228 + 0.1230
        rest: 0.79  // 0.6519 + 0.1353
    },
    weekend: { 
        peak: 0.60, // 0.4474 + 0.1476
        mid: 0.26,  // 0.2091 + 0.0492 (Super tanio!)
        rest: 0.79  // 0.6519 + 0.1353
    },
  }
};

// --- Logic Helpers ---

const isG12Peak = (hour: number): boolean => {
  return (hour >= 6 && hour < 13) || (hour >= 15 && hour < 22);
};

// Standard G13 (Tauron Old)
const getG13Zone = (hour: number, isSummer: boolean, isWeekend: boolean): 1 | 2 | 3 => {
  if (isWeekend) return 3;
  if (hour >= 7 && hour < 13) return 1;
  if (isSummer) {
    if (hour >= 19 && hour < 22) return 2;
  } else {
    if (hour >= 16 && hour < 21) return 2;
  }
  return 3;
};

// G13S "Smart" Logic (zgodnie z tabelą PDF)
// Szczyt: 07:00-10:00 oraz 17:00-21:00
// Południe: 12:00-15:00
// Reszta: Pozostałe
const getG13SZone = (hour: number): 'peak' | 'mid' | 'rest' => {
    if ((hour >= 7 && hour < 10) || (hour >= 17 && hour < 21)) return 'peak';
    if (hour >= 12 && hour < 15) return 'mid';
    return 'rest';
};

// --- Components ---

const Header = () => (
  <header className="bg-gradient-to-r from-emerald-600 to-teal-700 text-white p-6 shadow-lg">
    <div className="max-w-4xl mx-auto flex items-center justify-between">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Zap className="h-6 w-6" />
          Kalkulator Taryf Tauron 2026
        </h1>
        <p className="text-emerald-100 text-sm mt-1">
          Porównanie G11-G13S z uwzględnieniem cen Nowa Energia (brutto)
        </p>
      </div>
    </div>
  </header>
);

const PriceEditor = ({
  prices,
  setPrices,
  customTariffs,
  setCustomTariffs,
  isOpen,
  toggleOpen,
}: {
  prices: PriceConfig;
  setPrices: (p: PriceConfig) => void;
  customTariffs: CustomTariff[];
  setCustomTariffs: React.Dispatch<React.SetStateAction<CustomTariff[]>>;
  isOpen: boolean;
  toggleOpen: () => void;
}) => {
  const [activeTab, setActiveTab] = useState<'tauron' | 'custom'>('tauron');
  const [newTariffName, setNewTariffName] = useState('');
  const [newTariffTemplate, setNewTariffTemplate] = useState<TariffTemplate>('G11');

  const handleChange = (path: string, value: string) => {
    const numVal = parseFloat(value);
    if (isNaN(numVal)) return;
    const newPrices = JSON.parse(JSON.stringify(prices));
    // Path mapping
    if (path === 'g11') newPrices.g11 = numVal;
    else if (path === 'g12.peak') newPrices.g12.peak = numVal;
    else if (path === 'g12.offPeak') newPrices.g12.offPeak = numVal;
    else if (path === 'g12w.peak') newPrices.g12w.peak = numVal;
    else if (path === 'g12w.offPeak') newPrices.g12w.offPeak = numVal;
    else if (path === 'g13.morningPeak') newPrices.g13.morningPeak = numVal;
    else if (path === 'g13.afternoonPeak') newPrices.g13.afternoonPeak = numVal;
    else if (path === 'g13.offPeak') newPrices.g13.offPeak = numVal;
    else if (path === 'tradeFee') newPrices.tradeFee = numVal;
    setPrices(newPrices);
  };

  const handleAddCustom = () => {
    const id = Date.now().toString();
    const tariff: CustomTariff = {
      id,
      name: newTariffName || `Moja Taryfa ${customTariffs.length + 1}`,
      template: newTariffTemplate,
      prices: { p1: 1.00, p2: 0.60, p3: 0.50 }, 
      g13s: newTariffTemplate === 'G13S' ? JSON.parse(JSON.stringify(DEFAULT_G13S)) : undefined,
      tradeFee: 0
    };
    setCustomTariffs([...customTariffs, tariff]);
    setNewTariffName('');
  };

  const updateCustomTariff = (id: string, field: string, value: any) => {
    setCustomTariffs(prev => prev.map(t => {
      if (t.id !== id) return t;
      if (field === 'name') return { ...t, name: value };
      if (field === 'tradeFee') return { ...t, tradeFee: parseFloat(value) || 0 };
      
      // Standard Fields
      if (field.startsWith('price.')) {
        const pKey = field.split('.')[1] as 'p1'|'p2'|'p3';
        return { ...t, prices: { ...t.prices, [pKey]: parseFloat(value) || 0 } };
      }

      // G13S Matrix Fields
      if (field.startsWith('g13s.') && t.g13s) {
          const parts = field.split('.'); // g13s.winter.workday.peak
          const season = parts[1] as 'winter' | 'summer';
          const day = parts[2] as 'workday' | 'weekend';
          const zone = parts[3] as 'peak' | 'mid' | 'rest';
          
          const newG13s = { ...t.g13s };
          newG13s[season][day][zone] = parseFloat(value) || 0;
          return { ...t, g13s: newG13s };
      }

      return t;
    }));
  };

  const removeCustomTariff = (id: string) => {
    setCustomTariffs(prev => prev.filter(t => t.id !== id));
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden mb-6">
      <button
        onClick={toggleOpen}
        className="w-full flex items-center justify-between p-4 bg-slate-50 hover:bg-slate-100 transition-colors"
      >
        <div className="flex items-center gap-2 text-slate-700 font-medium">
          <Settings className="h-5 w-5" />
          <span>Konfigurator Cenników (Standardowe i G13S)</span>
        </div>
        {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
      </button>

      {isOpen && (
        <div className="p-4 bg-white animate-in fade-in slide-in-from-top-2">
          
          {/* Tabs */}
          <div className="flex gap-2 mb-6 border-b border-slate-100 pb-2">
            <button 
              onClick={() => setActiveTab('tauron')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${activeTab === 'tauron' ? 'bg-emerald-100 text-emerald-700' : 'text-slate-500 hover:bg-slate-50'}`}
            >
              Ceny Tauron (Bazowe)
            </button>
            <button 
              onClick={() => setActiveTab('custom')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${activeTab === 'custom' ? 'bg-purple-100 text-purple-700' : 'text-slate-500 hover:bg-slate-50'}`}
            >
              Własne Taryfy ({customTariffs.length})
            </button>
          </div>

          {activeTab === 'tauron' ? (
            /* TAURON PRICES EDIT */
            <>
              <div className="mb-6 bg-blue-50 p-3 rounded-lg border border-blue-100 flex flex-col sm:flex-row gap-4 items-start sm:items-center">
                 <div className="flex-1">
                    <label className="text-sm font-bold text-blue-800 block mb-1">Opłata handlowa Tauron (zł/miesiąc)</label>
                    <span className="text-xs text-blue-600 block">Doliczana do każdej standardowej taryfy (G11-G13). Domyślnie 31.50 zł.</span>
                 </div>
                 <input
                    type="number"
                    value={prices.tradeFee}
                    onChange={(e) => handleChange('tradeFee', e.target.value)}
                    className="w-24 p-2 border rounded-md font-mono text-sm border-blue-200 focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>

              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-3">
                    <div className="font-semibold text-slate-700 border-b pb-1">G11</div>
                    <InputLabel label="Cena całodobowa" val={prices.g11} onChange={(v) => handleChange('g11', v)} />
                </div>
                <div className="space-y-3">
                    <div className="font-semibold text-slate-700 border-b pb-1">G12</div>
                    <InputLabel label="Szczyt (Dzień)" val={prices.g12.peak} onChange={(v) => handleChange('g12.peak', v)} />
                    <InputLabel label="Pozaszczyt (Noc)" val={prices.g12.offPeak} onChange={(v) => handleChange('g12.offPeak', v)} />
                </div>
                <div className="space-y-3">
                    <div className="font-semibold text-slate-700 border-b pb-1">G12w</div>
                    <InputLabel label="Szczyt" val={prices.g12w.peak} onChange={(v) => handleChange('g12w.peak', v)} />
                    <InputLabel label="Weekend+" val={prices.g12w.offPeak} onChange={(v) => handleChange('g12w.offPeak', v)} />
                </div>
                <div className="space-y-3">
                    <div className="font-semibold text-slate-700 border-b pb-1">G13 (Standard)</div>
                    <InputLabel label="Szczyt I (Ranek)" val={prices.g13.morningPeak} onChange={(v) => handleChange('g13.morningPeak', v)} />
                    <InputLabel label="Szczyt II (Popoł)" val={prices.g13.afternoonPeak} onChange={(v) => handleChange('g13.afternoonPeak', v)} />
                    <InputLabel label="Reszta (Tanie)" val={prices.g13.offPeak} onChange={(v) => handleChange('g13.offPeak', v)} />
                </div>
              </div>
            </>
          ) : (
            /* CUSTOM TARIFFS EDIT */
            <div className="space-y-6">
              
              {/* Add New */}
              <div className="bg-slate-50 p-4 rounded-lg border border-slate-200">
                <h4 className="text-sm font-bold text-slate-700 mb-3">Dodaj nową taryfę</h4>
                <div className="flex flex-col sm:flex-row gap-3">
                    <input 
                        type="text" 
                        placeholder="Nazwa (np. Moje G13S)" 
                        value={newTariffName}
                        onChange={e => setNewTariffName(e.target.value)}
                        className="flex-1 p-2 border rounded text-sm focus:ring-2 focus:ring-purple-500 outline-none"
                    />
                    <select 
                        value={newTariffTemplate}
                        onChange={(e) => setNewTariffTemplate(e.target.value as TariffTemplate)}
                        className="p-2 border rounded text-sm bg-white focus:ring-2 focus:ring-purple-500 outline-none"
                    >
                        <option value="G11">G11 (1 strefa)</option>
                        <option value="G12">G12 (2 strefy)</option>
                        <option value="G12w">G12w (Weekend)</option>
                        <option value="G13">G13 (3 strefy Standard)</option>
                        <option value="G13S">G13S (Smart - Matrix)</option>
                    </select>
                    <button 
                        onClick={handleAddCustom}
                        disabled={!newTariffName}
                        className="bg-purple-600 text-white px-4 py-2 rounded text-sm font-medium hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                    >
                        <Plus className="h-4 w-4" /> Dodaj
                    </button>
                </div>
              </div>

              {/* List */}
              {customTariffs.length === 0 ? (
                <div className="text-center py-8 text-slate-400 text-sm">
                    Brak własnych taryf.
                </div>
              ) : (
                <div className="grid gap-6">
                    {customTariffs.map(tariff => (
                        <div key={tariff.id} className="border border-slate-200 rounded-lg p-4 relative group hover:border-purple-300 transition-colors bg-white">
                            <button 
                                onClick={() => removeCustomTariff(tariff.id)}
                                className="absolute top-2 right-2 text-slate-300 hover:text-red-500 p-1"
                                title="Usuń"
                            >
                                <Trash2 className="h-4 w-4" />
                            </button>
                            
                            <div className="mb-4 pr-8 flex flex-col sm:flex-row sm:items-baseline gap-2">
                                <input 
                                    value={tariff.name}
                                    onChange={(e) => updateCustomTariff(tariff.id, 'name', e.target.value)}
                                    className="font-bold text-slate-800 text-lg bg-transparent border-b border-transparent hover:border-slate-300 focus:border-purple-500 outline-none w-full sm:w-auto"
                                />
                                <span className="text-xs text-purple-600 bg-purple-50 px-2 py-0.5 rounded-full whitespace-nowrap w-fit">
                                    Wzór: {tariff.template}
                                </span>
                            </div>

                            {/* Standard Inputs */}
                            {tariff.template !== 'G13S' && (
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 items-end">
                                    <div>
                                        <label className="text-[10px] uppercase text-slate-500 font-semibold block mb-1">
                                            {tariff.template === 'G11' ? 'Cena kWh' : 'Strefa I'}
                                        </label>
                                        <input 
                                            type="number" step="0.01"
                                            value={tariff.prices.p1}
                                            onChange={(e) => updateCustomTariff(tariff.id, 'price.p1', e.target.value)}
                                            className="w-full p-1.5 border rounded text-sm font-mono focus:ring-1 focus:ring-purple-500"
                                        />
                                    </div>
                                    {(tariff.template !== 'G11') && (
                                        <div>
                                            <label className="text-[10px] uppercase text-slate-500 font-semibold block mb-1">
                                                Strefa II
                                            </label>
                                            <input 
                                                type="number" step="0.01"
                                                value={tariff.prices.p2}
                                                onChange={(e) => updateCustomTariff(tariff.id, 'price.p2', e.target.value)}
                                                className="w-full p-1.5 border rounded text-sm font-mono focus:ring-1 focus:ring-purple-500"
                                            />
                                        </div>
                                    )}
                                    {tariff.template === 'G13' && (
                                        <div>
                                            <label className="text-[10px] uppercase text-slate-500 font-semibold block mb-1">
                                                Strefa III
                                            </label>
                                            <input 
                                                type="number" step="0.01"
                                                value={tariff.prices.p3}
                                                onChange={(e) => updateCustomTariff(tariff.id, 'price.p3', e.target.value)}
                                                className="w-full p-1.5 border rounded text-sm font-mono focus:ring-1 focus:ring-purple-500"
                                            />
                                        </div>
                                    )}
                                     <div>
                                        <label className="text-[10px] uppercase text-slate-500 font-semibold block mb-1">
                                            Opłata Handlowa
                                        </label>
                                        <input 
                                            type="number" step="1"
                                            value={tariff.tradeFee}
                                            onChange={(e) => updateCustomTariff(tariff.id, 'tradeFee', e.target.value)}
                                            className="w-full p-1.5 border rounded text-sm font-mono focus:ring-1 focus:ring-purple-500 bg-slate-50"
                                        />
                                    </div>
                                </div>
                            )}

                            {/* G13S Matrix Inputs */}
                            {tariff.template === 'G13S' && tariff.g13s && (
                                <div className="mt-2 bg-slate-50 p-3 rounded-lg border border-slate-200">
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                        {/* WINTER */}
                                        <div>
                                            <h5 className="text-xs font-bold text-blue-600 flex items-center gap-1 mb-2">
                                                <Snowflake className="h-3 w-3" /> ZIMA (Paź - Mar)
                                            </h5>
                                            <div className="grid grid-cols-3 gap-2 text-center text-[10px] font-semibold text-slate-500 mb-1">
                                                <div>SZCZYT<br/>(07-10, 17-21)</div>
                                                <div>POŁUDNIE<br/>(12-15)</div>
                                                <div>RESZTA<br/>(Inne)</div>
                                            </div>
                                            <div className="space-y-2">
                                                <div className="grid grid-cols-3 gap-2 items-center">
                                                    <div className="text-[10px] font-bold text-slate-400 absolute -ml-12">Robocze</div>
                                                    <input type="number" step="0.01" className="p-1 border rounded text-xs text-center"
                                                        value={tariff.g13s.winter.workday.peak}
                                                        onChange={(e) => updateCustomTariff(tariff.id, 'g13s.winter.workday.peak', e.target.value)}
                                                    />
                                                    <input type="number" step="0.01" className="p-1 border rounded text-xs text-center"
                                                        value={tariff.g13s.winter.workday.mid}
                                                        onChange={(e) => updateCustomTariff(tariff.id, 'g13s.winter.workday.mid', e.target.value)}
                                                    />
                                                    <input type="number" step="0.01" className="p-1 border rounded text-xs text-center"
                                                        value={tariff.g13s.winter.workday.rest}
                                                        onChange={(e) => updateCustomTariff(tariff.id, 'g13s.winter.workday.rest', e.target.value)}
                                                    />
                                                </div>
                                                <div className="grid grid-cols-3 gap-2 items-center">
                                                    <div className="text-[10px] font-bold text-slate-400 absolute -ml-12">Weekend</div>
                                                    <input type="number" step="0.01" className="p-1 border rounded text-xs text-center"
                                                        value={tariff.g13s.winter.weekend.peak}
                                                        onChange={(e) => updateCustomTariff(tariff.id, 'g13s.winter.weekend.peak', e.target.value)}
                                                    />
                                                    <input type="number" step="0.01" className="p-1 border rounded text-xs text-center"
                                                        value={tariff.g13s.winter.weekend.mid}
                                                        onChange={(e) => updateCustomTariff(tariff.id, 'g13s.winter.weekend.mid', e.target.value)}
                                                    />
                                                    <input type="number" step="0.01" className="p-1 border rounded text-xs text-center"
                                                        value={tariff.g13s.winter.weekend.rest}
                                                        onChange={(e) => updateCustomTariff(tariff.id, 'g13s.winter.weekend.rest', e.target.value)}
                                                    />
                                                </div>
                                            </div>
                                        </div>

                                        {/* SUMMER */}
                                        <div>
                                            <h5 className="text-xs font-bold text-orange-500 flex items-center gap-1 mb-2">
                                                <Sun className="h-3 w-3" /> LATO (Kwi - Wrz)
                                            </h5>
                                            <div className="grid grid-cols-3 gap-2 text-center text-[10px] font-semibold text-slate-500 mb-1">
                                                <div>SZCZYT<br/>(07-10, 17-21)</div>
                                                <div>POŁUDNIE<br/>(12-15)</div>
                                                <div>RESZTA<br/>(Inne)</div>
                                            </div>
                                            <div className="space-y-2">
                                                <div className="grid grid-cols-3 gap-2 items-center">
                                                    <input type="number" step="0.01" className="p-1 border rounded text-xs text-center"
                                                        value={tariff.g13s.summer.workday.peak}
                                                        onChange={(e) => updateCustomTariff(tariff.id, 'g13s.summer.workday.peak', e.target.value)}
                                                    />
                                                    <input type="number" step="0.01" className="p-1 border rounded text-xs text-center"
                                                        value={tariff.g13s.summer.workday.mid}
                                                        onChange={(e) => updateCustomTariff(tariff.id, 'g13s.summer.workday.mid', e.target.value)}
                                                    />
                                                    <input type="number" step="0.01" className="p-1 border rounded text-xs text-center"
                                                        value={tariff.g13s.summer.workday.rest}
                                                        onChange={(e) => updateCustomTariff(tariff.id, 'g13s.summer.workday.rest', e.target.value)}
                                                    />
                                                </div>
                                                <div className="grid grid-cols-3 gap-2 items-center">
                                                    <input type="number" step="0.01" className="p-1 border rounded text-xs text-center"
                                                        value={tariff.g13s.summer.weekend.peak}
                                                        onChange={(e) => updateCustomTariff(tariff.id, 'g13s.summer.weekend.peak', e.target.value)}
                                                    />
                                                    <input type="number" step="0.01" className="p-1 border rounded text-xs text-center"
                                                        value={tariff.g13s.summer.weekend.mid}
                                                        onChange={(e) => updateCustomTariff(tariff.id, 'g13s.summer.weekend.mid', e.target.value)}
                                                    />
                                                    <input type="number" step="0.01" className="p-1 border rounded text-xs text-center"
                                                        value={tariff.g13s.summer.weekend.rest}
                                                        onChange={(e) => updateCustomTariff(tariff.id, 'g13s.summer.weekend.rest', e.target.value)}
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                    
                                    <div className="mt-4 pt-3 border-t border-slate-200">
                                         <label className="text-[10px] uppercase text-slate-500 font-semibold block mb-1">
                                            Opłata Handlowa (zł/mc)
                                        </label>
                                        <input 
                                            type="number" step="1"
                                            value={tariff.tradeFee}
                                            onChange={(e) => updateCustomTariff(tariff.id, 'tradeFee', e.target.value)}
                                            className="w-24 p-1.5 border rounded text-sm font-mono focus:ring-1 focus:ring-purple-500 bg-white"
                                        />
                                    </div>
                                </div>
                            )}

                        </div>
                    ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const InputLabel = ({label, val, onChange}: {label: string, val: number, onChange: (v: string) => void}) => (
    <div>
        <label className="text-xs text-slate-500 block mb-1">{label}</label>
        <input
            type="number"
            step="0.01"
            value={val}
            onChange={(e) => onChange(e.target.value)}
            className="w-full p-2 border rounded-md font-mono text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
        />
    </div>
);

// New Multi-Profile Usage Chart
const UsageChart = ({ 
    profiles, 
    setProfile 
}: { 
    profiles: { 
        winterWork: number[], winterWeek: number[], 
        summerWork: number[], summerWeek: number[] 
    }, 
    setProfile: (key: string, data: number[]) => void 
}) => {
  const [activeTab, setActiveTab] = useState<'winterWork' | 'winterWeek' | 'summerWork' | 'summerWeek'>('winterWork');

  const currentProfile = profiles[activeTab];

  const handleInteraction = (index: number) => {
    const newProfile = [...currentProfile];
    newProfile[index] = (newProfile[index] + 1) % 4;
    setProfile(activeTab, newProfile);
  };

  const getLevelColor = (level: number) => {
    switch (level) {
      case 0: return 'bg-slate-200';
      case 1: return 'bg-emerald-300';
      case 2: return 'bg-purple-400';
      case 3: return 'bg-pink-600';
      default: return 'bg-slate-200';
    }
  };

  return (
    <div className="mb-8 select-none">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end mb-4 gap-2">
        <label className="font-semibold text-slate-700 flex items-center gap-2">
          <Info className="h-4 w-4 text-emerald-600" />
          Profil Zużycia (Edytowalny)
        </label>
        
        {/* Profile Tabs */}
        <div className="flex bg-slate-100 p-1 rounded-lg text-xs gap-1">
            <button 
                onClick={() => setActiveTab('winterWork')}
                className={`px-3 py-1.5 rounded-md flex items-center gap-1 transition-all ${activeTab === 'winterWork' ? 'bg-white shadow text-blue-600 font-bold' : 'text-slate-500 hover:bg-slate-200'}`}
            >
                <Snowflake className="h-3 w-3" /> <Briefcase className="h-3 w-3" /> Zima Roboczy
            </button>
            <button 
                onClick={() => setActiveTab('winterWeek')}
                className={`px-3 py-1.5 rounded-md flex items-center gap-1 transition-all ${activeTab === 'winterWeek' ? 'bg-white shadow text-blue-500 font-bold' : 'text-slate-500 hover:bg-slate-200'}`}
            >
                <Snowflake className="h-3 w-3" /> <Coffee className="h-3 w-3" /> Zima Weekend
            </button>
            <button 
                onClick={() => setActiveTab('summerWork')}
                className={`px-3 py-1.5 rounded-md flex items-center gap-1 transition-all ${activeTab === 'summerWork' ? 'bg-white shadow text-orange-600 font-bold' : 'text-slate-500 hover:bg-slate-200'}`}
            >
                <Sun className="h-3 w-3" /> <Briefcase className="h-3 w-3" /> Lato Roboczy
            </button>
            <button 
                onClick={() => setActiveTab('summerWeek')}
                className={`px-3 py-1.5 rounded-md flex items-center gap-1 transition-all ${activeTab === 'summerWeek' ? 'bg-white shadow text-orange-500 font-bold' : 'text-slate-500 hover:bg-slate-200'}`}
            >
                <Sun className="h-3 w-3" /> <Coffee className="h-3 w-3" /> Lato Weekend
            </button>
        </div>
      </div>
      
      <div className="h-48 flex items-end gap-1 sm:gap-2 border-b border-slate-200 pb-1 relative bg-white rounded-lg p-2">
         {/* Background Grid Lines for easier reading */}
         <div className="absolute inset-0 pointer-events-none flex flex-col justify-between px-2 pb-6 opacity-10">
            <div className="border-t border-slate-400 w-full h-px"></div>
            <div className="border-t border-slate-400 w-full h-px"></div>
            <div className="border-t border-slate-400 w-full h-px"></div>
         </div>

        {currentProfile.map((level, hour) => {
          const isG12P = isG12Peak(hour);
          const isG13S_Mid = getG13SZone(hour) === 'mid';
          const isG13S_Peak = getG13SZone(hour) === 'peak';
          
          return (
            <div 
                key={hour} 
                className="flex-1 h-full flex flex-col justify-end items-center group relative cursor-pointer hover:bg-slate-50 rounded-t-sm z-10" 
                onClick={() => handleInteraction(hour)}
            >
               {/* Tooltip */}
               <div className="absolute bottom-full mb-2 hidden group-hover:block z-50 pointer-events-none">
                <div className="bg-slate-800 text-white text-[10px] px-2 py-1 rounded shadow-lg whitespace-nowrap z-50">
                  <span className="font-bold">Godzina {hour}:00</span><br/>
                  G13S: {isG13S_Peak ? 'SZCZYT' : isG13S_Mid ? 'POŁUDNIE' : 'RESZTA'}<br/>
                  G12: {isG12P ? 'SZCZYT' : 'NOC'}
                </div>
              </div>

              <div 
                className={`w-full rounded-t-sm transition-all duration-200 ${getLevelColor(level)} ${isG12P ? 'opacity-100' : 'opacity-80'}`}
                style={{ height: `${(level + 1) * 25}%` }}
              ></div>
              
              <span className={`text-[9px] sm:text-[10px] mt-1 absolute -bottom-5 ${hour % 3 === 0 ? 'text-slate-600 font-bold' : 'text-slate-300'}`}>
                {hour}
              </span>
              
              {/* Indicators */}
              {isG13S_Mid && <div className="absolute top-full mt-2 w-1 h-1 bg-green-500 rounded-full" title="Tanie Południe G13S"></div>}
              {isG13S_Peak && <div className="absolute top-full mt-2 w-1 h-1 bg-red-500 rounded-full" title="Szczyt G13S"></div>}
            </div>
          );
        })}
      </div>
      
      <div className="mt-8 flex justify-center gap-4 text-xs text-slate-500">
        <div className="flex items-center gap-1"><div className="w-2 h-2 bg-green-500 rounded-full"></div>G13S Południe</div>
        <div className="flex items-center gap-1"><div className="w-2 h-2 bg-red-500 rounded-full"></div>G13S Szczyt</div>
      </div>
    </div>
  );
};

const ResultCard = ({ title, cost, isBest, details, tariffCode, isCustom }: { title: string, cost: number, isBest: boolean, details: string, tariffCode: string, isCustom?: boolean }) => (
  <div className={`relative p-6 rounded-xl border-2 transition-all duration-300 flex flex-col justify-between
    ${isBest ? 'border-pink-500 bg-pink-50 shadow-md transform scale-105 z-10' : isCustom ? 'border-purple-200 bg-purple-50' : 'border-slate-100 bg-white shadow-sm hover:border-slate-200'}
  `}>
    {isBest && (
      <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-pink-600 text-white text-xs font-bold px-3 py-1 rounded-full shadow-sm flex items-center gap-1">
        <Zap className="h-3 w-3" /> NAJTANIEJ
      </div>
    )}
    <div>
        <div className="flex justify-between items-start mb-2">
        <div>
            <h3 className={`text-lg font-bold ${isCustom ? 'text-purple-800' : 'text-slate-800'}`}>{tariffCode}</h3>
            <p className="text-xs text-slate-500">{title}</p>
        </div>
        <div className={`text-xl font-bold ${isBest ? 'text-pink-600' : 'text-slate-700'}`}>
            {cost.toFixed(0)} <span className="text-xs font-normal text-slate-500">zł</span>
        </div>
        </div>
        
        <div className={`h-1 w-full rounded-full overflow-hidden mb-3 ${isBest ? 'bg-pink-200' : 'bg-slate-200'}`}>
            <div className={`h-full ${isBest ? 'bg-pink-500' : 'bg-slate-400'}`} style={{ width: '40%' }}></div>
        </div>
        
        <p className="text-xs text-slate-500 leading-relaxed">
        {details}
        </p>
    </div>
    {isCustom && (
        <div className="mt-3 pt-3 border-t border-purple-100 text-[10px] text-purple-600 uppercase font-bold tracking-wider">
            Własna taryfa
        </div>
    )}
  </div>
);

// --- Main App ---

export default function TauronCalculator() {
  const [annualUsage, setAnnualUsage] = useState<number>(3000);
  const [prices, setPrices] = useState<PriceConfig>(DEFAULT_PRICES);
  const [customTariffs, setCustomTariffs] = useState<CustomTariff[]>([]);
  const [showPriceEditor, setShowPriceEditor] = useState(false);
  
  // 4 Profiles State
  const [profiles, setProfiles] = useState({
    winterWork: [0,0,0,0,0,0, 1,2,1,0,1,1, 1,2,2,2,3,3, 3,3,2,1,0,0],
    winterWeek: [0,0,0,0,0,0, 1,1,2,3,3,3, 3,2,1,1,2,3, 3,3,2,1,1,0],
    summerWork: [0,0,0,0,0,0, 1,1,1,0,0,0, 0,0,1,2,3,2, 2,2,1,1,0,0],
    summerWeek: [0,0,0,0,0,0, 0,1,1,2,2,2, 2,2,1,1,2,2, 2,2,1,0,0,0],
  });

  const handleProfileChange = (key: string, data: number[]) => {
      setProfiles(prev => ({ ...prev, [key]: data }));
  };

  // --- Calculations ---

  const results = useMemo(() => {
    // 1. Calculate Weights for each profile
    const getWeights = (profile: number[]) => profile.map(l => l === 0 ? 1 : l === 1 ? 3 : l === 2 ? 6 : 12);
    
    const weightsWinWork = getWeights(profiles.winterWork);
    const weightsWinWeek = getWeights(profiles.winterWeek);
    const weightsSumWork = getWeights(profiles.summerWork);
    const weightsSumWeek = getWeights(profiles.summerWeek);

    const sumWeightsWinWork = weightsWinWork.reduce((a,b)=>a+b,0);
    const sumWeightsWinWeek = weightsWinWeek.reduce((a,b)=>a+b,0);
    const sumWeightsSumWork = weightsSumWork.reduce((a,b)=>a+b,0);
    const sumWeightsSumWeek = weightsSumWeek.reduce((a,b)=>a+b,0);

    // 2. Simulation Constants
    const winterWorkdays = 125;
    const winterWeekends = 57;
    const summerWorkdays = 126;
    const summerWeekends = 57;

    // 3. Unit Value Calculation
    // Total "Units" in a year = (Days * DailyUnits) for each type
    const totalAnnualUnits = 
        (winterWorkdays * sumWeightsWinWork) + 
        (winterWeekends * sumWeightsWinWeek) + 
        (summerWorkdays * sumWeightsSumWork) + 
        (summerWeekends * sumWeightsSumWeek);
    
    const kwhPerUnit = annualUsage / totalAnnualUnits;

    // Helper to calc cost for any price set
    const calculateTariffCost = (
        template: TariffTemplate, 
        p: { p1: number, p2?: number, p3?: number },
        fee: number,
        g13sConfig?: G13SConfig
    ) => {
        const calcDay = (weights: number[], isWeekend: boolean, isSummer: boolean) => {
            let cost = 0;
            
            weights.forEach((weight, hour) => {
                const kwh = weight * kwhPerUnit;
                
                if (template === 'G11') {
                    cost += kwh * p.p1;
                } else if (template === 'G12') {
                    if (isG12Peak(hour)) cost += kwh * p.p1;
                    else cost += kwh * (p.p2 || p.p1);
                } else if (template === 'G12w') {
                    if (isWeekend) cost += kwh * (p.p2 || p.p1);
                    else {
                         if (isG12Peak(hour)) cost += kwh * p.p1;
                         else cost += kwh * (p.p2 || p.p1);
                    }
                } else if (template === 'G13') {
                    const zone = getG13Zone(hour, isSummer, isWeekend);
                    if (zone === 1) cost += kwh * p.p1;
                    else if (zone === 2) cost += kwh * (p.p2 || p.p1);
                    else cost += kwh * (p.p3 || p.p1);
                } else if (template === 'G13S' && g13sConfig) {
                    const zoneType = getG13SZone(hour);
                    const season = isSummer ? 'summer' : 'winter';
                    const day = isWeekend ? 'weekend' : 'workday';
                    const price = g13sConfig[season][day][zoneType];
                    cost += kwh * price;
                }
            });
            return cost;
        };

        const totalCost = 
            (calcDay(weightsWinWork, false, false) * winterWorkdays) + 
            (calcDay(weightsWinWeek, true, false) * winterWeekends) + 
            (calcDay(weightsSumWork, false, true) * summerWorkdays) + 
            (calcDay(weightsSumWeek, true, true) * summerWeekends);
        
        return totalCost + (fee * 12);
    };

    // Standard Tariffs
    const stdG11 = calculateTariffCost('G11', { p1: prices.g11 }, prices.tradeFee);
    const stdG12 = calculateTariffCost('G12', { p1: prices.g12.peak, p2: prices.g12.offPeak }, prices.tradeFee);
    const stdG12w = calculateTariffCost('G12w', { p1: prices.g12w.peak, p2: prices.g12w.offPeak }, prices.tradeFee);
    const stdG13 = calculateTariffCost('G13', { p1: prices.g13.morningPeak, p2: prices.g13.afternoonPeak, p3: prices.g13.offPeak }, prices.tradeFee);

    // G13S Standard (Using Default G13S Config but applied as a Standard Option)
    // We add a virtual standard G13S result for comparison
    const stdG13S = calculateTariffCost('G13S', { p1: 0 }, prices.tradeFee, DEFAULT_G13S);

    // Custom Tariffs
    const customResults = customTariffs.map(t => ({
        ...t,
        cost: calculateTariffCost(t.template, t.prices, t.tradeFee, t.g13s)
    }));

    return {
      std: { G11: stdG11, G12: stdG12, G12w: stdG12w, G13: stdG13, G13S: stdG13S },
      custom: customResults
    };
  }, [annualUsage, prices, profiles, customTariffs]);

  const bestTariffId = useMemo(() => {
    let bestId = 'G11';
    let minCost = results.std.G11;

    if (results.std.G12 < minCost) { minCost = results.std.G12; bestId = 'G12'; }
    if (results.std.G12w < minCost) { minCost = results.std.G12w; bestId = 'G12w'; }
    if (results.std.G13 < minCost) { minCost = results.std.G13; bestId = 'G13'; }
    if (results.std.G13S < minCost) { minCost = results.std.G13S; bestId = 'G13S'; }
    
    results.custom.forEach(c => {
        if (c.cost < minCost) {
            minCost = c.cost;
            bestId = c.id;
        }
    });

    return bestId;
  }, [results]);

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-800 pb-12">
      <Header />
      
      <main className="max-w-6xl mx-auto p-4 sm:p-6 space-y-8">
        
        {/* Top Section: Inputs & Chart */}
        <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
          <div className="mb-8">
            <label className="block text-sm font-semibold text-slate-700 mb-2">Roczne zużycie energii (kWh)</label>
            <div className="flex items-center gap-4 max-w-lg">
                <input
                  type="range"
                  min="500"
                  max="10000"
                  step="100"
                  value={annualUsage}
                  onChange={(e) => setAnnualUsage(parseInt(e.target.value))}
                  className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-emerald-600"
                />
                <input
                  type="number"
                  value={annualUsage}
                  onChange={(e) => setAnnualUsage(parseInt(e.target.value))}
                  className="w-24 p-2 border border-slate-300 rounded-md text-right font-mono"
                />
            </div>
            <p className="text-xs text-slate-400 mt-2">Dla pompy ciepła: sprawdź G12w (Weekend) lub G13S (Tanie południe dla PV).</p>
          </div>
          
          <UsageChart profiles={profiles} setProfile={handleProfileChange} />
        </section>

        {/* Configuration */}
        <PriceEditor 
          prices={prices} 
          setPrices={setPrices} 
          customTariffs={customTariffs}
          setCustomTariffs={setCustomTariffs}
          isOpen={showPriceEditor} 
          toggleOpen={() => setShowPriceEditor(!showPriceEditor)} 
        />

        {/* Results Grid */}
        <section>
          <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2 mb-6">
            <Calendar className="h-5 w-5 text-purple-600" />
            Porównanie Kosztów
          </h2>
          
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
            {/* Standard Results */}
            <ResultCard 
              tariffCode="G11"
              title="Standardowa"
              cost={results.std.G11}
              isBest={bestTariffId === 'G11'}
              details={`Stała cena. Bezpieczna, jeśli nie zarządzasz zużyciem.`}
            />
            <ResultCard 
              tariffCode="G12"
              title="Dzień / Noc"
              cost={results.std.G12}
              isBest={bestTariffId === 'G12'}
              details={`Taniej w nocy (22-6) i w środku dnia (13-15).`}
            />
            <ResultCard 
              tariffCode="G12w"
              title="Weekendowa"
              cost={results.std.G12w}
              isBest={bestTariffId === 'G12w'}
              details={`Tanie weekendy. Idealna dla osób piorących w soboty.`}
            />
            <ResultCard 
              tariffCode="G13"
              title="Trzystrefowa"
              cost={results.std.G13}
              isBest={bestTariffId === 'G13'}
              details={`Klasyczna G13. Unikaj szczytu popołudniowego zimą.`}
            />
             <ResultCard 
              tariffCode="G13S"
              title="Smart (Nowość!)"
              cost={results.std.G13S}
              isBest={bestTariffId === 'G13S'}
              details={`Super tanie godziny 12:00-15:00. Idealne pod fotowoltaikę!`}
            />

            {/* Custom Results */}
            {results.custom.map(c => (
                 <ResultCard 
                    key={c.id}
                    tariffCode={c.name}
                    title={`Wzór: ${c.template}`}
                    cost={c.cost}
                    isBest={bestTariffId === c.id}
                    details={c.template === 'G13S' 
                        ? 'Własna konfiguracja G13S.' 
                        : `Symulacja wg reguł ${c.template}.`}
                    isCustom={true}
               />
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
