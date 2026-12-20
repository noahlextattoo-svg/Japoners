import { useState } from 'react';

const LOCAL_RECOMMENDATIONS = {
  tokio: {
    mustSee: [
      'Paseo temprano por Yanaka Ginza y callejones laterales',
      'Mirador gratuito de barrio o santuario tranquilo al atardecer',
    ],
    localFood: [
      'Ramen de barra en callejón (evita locales con cola de turistas)',
      'Yakitori / izakaya pequeña con carta en japonés y mostrador',
      'Panadería o cafetería de especialidad de barrio para desayunar',
    ],
    mapsQueries: {
      mustSee: 'Tokyo Yanaka Ginza walking route',
      food: 'local ramen counter Tokyo non tourist',
      dinner: 'small izakaya yakitori Tokyo',
    },
  },
  kioto: {
    mustSee: [
      'Caminata a primera hora por Higashiyama antes de los buses',
      'Sendero del Filósofo o templos secundarios sin taquilla masificada',
    ],
    localFood: [
      'Set de comida casera (teishoku) en local familiar',
      'Udon o soba en tienda de barrio cerca de estaciones secundarias',
      'Dulce local (wagashi) para llevar',
    ],
    mapsQueries: {
      mustSee: 'Kyoto Philosopher Path quiet temples',
      food: 'Kyoto local teishoku lunch',
      dinner: 'Kyoto neighborhood izakaya',
    },
  },
  osaka: {
    mustSee: [
      'Shinsekai por la tarde y calles secundarias de Nakazakicho',
      'Mercado cubierto pequeño para picar sin sentarte en zonas saturadas',
    ],
    localFood: [
      'Kushikatsu o takoyaki en barra local (no en la avenida principal)',
      'Okonomiyaki en plancha compartida de barrio',
      'Taberna de pie (tachinomi) para una ronda rápida',
    ],
    mapsQueries: {
      mustSee: 'Osaka Nakazakicho cafes alleys',
      food: 'Osaka tachinomi local food',
      dinner: 'Osaka neighborhood okonomiyaki',
    },
  },
  nara: {
    mustSee: [
      'Zonas arboladas del parque alejadas de la entrada principal',
      'Calles históricas camino a Naramachi',
    ],
    localFood: [
      'Kakinoha-zushi o curry casero en local pequeño',
      'Casa de té tradicional en Naramachi',
    ],
    mapsQueries: {
      mustSee: 'Naramachi historic streets Nara',
      food: 'Nara local lunch Naramachi',
      dinner: 'Nara small izakaya',
    },
  },
  default: {
    mustSee: [
      'Barrio histórico a pie a primera hora de la mañana',
      'Mirador o paseo fluvial al caer la tarde',
    ],
    localFood: [
      'Menú del día o plato casero en bar de barrio con clientela local',
      'Mercado municipal o puesto de comida tradicional',
      'Sitio pequeño de tapas/raciones lejos de plazas principales',
    ],
    mapsQueries: {
      mustSee: 'historic neighborhood viewpoint',
      food: 'local neighborhood restaurant',
      dinner: 'small local tavern dinner',
    },
  },
};

function getCityRecommendation(cityOrLabel = '') {
  const key = String(cityOrLabel).toLowerCase();
  if (key.includes('tok') || key.includes('shib') || key.includes('shinj')) {
    return LOCAL_RECOMMENDATIONS.tokio;
  }
  if (key.includes('kyo') || key.includes('kio')) {
    return LOCAL_RECOMMENDATIONS.kioto;
  }
  if (key.includes('osa') || key.includes('namba')) {
    return LOCAL_RECOMMENDATIONS.osaka;
  }
  if (key.includes('nara')) {
    return LOCAL_RECOMMENDATIONS.nara;
  }
  return LOCAL_RECOMMENDATIONS.default;
}

function buildMapsSearchUrl(query, coords) {
  const q = encodeURIComponent(query);
  if (coords && typeof coords.lat === 'number' && typeof coords.lng === 'number') {
    return `https://www.google.com/maps/search/?api=1&query=${q}&center=${coords.lat},${coords.lng}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${q}`;
}

export default function ItineraryRecommendations({ cityLabel = '', lat, lng }) {
  const [isOpen, setIsOpen] = useState(false);

  const rec = getCityRecommendation(cityLabel);
  const coords =
    typeof lat === 'number' && typeof lng === 'number' ? { lat, lng } : null;

  return (
    <div className="mt-3 rounded-2xl border border-stone-200/80 bg-[#FAF8F5] p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-stone-600">
          Imprescindibles y comida local
        </span>
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className="text-xs font-semibold text-rose-700 hover:underline"
        >
          {isOpen ? 'Ocultar' : 'Ver ideas'}
        </button>
      </div>

      {isOpen && (
        <div className="mt-2.5 space-y-2.5 text-xs text-stone-700">
          <div>
            <p className="font-semibold text-stone-900">Qué no perderse</p>
            <ul className="mt-1 list-disc pl-4 space-y-0.5">
              {rec.mustSee.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>

          <div>
            <p className="font-semibold text-stone-900">Comer local (poco turístico)</p>
            <ul className="mt-1 list-disc pl-4 space-y-0.5">
              {rec.localFood.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <a
              href={buildMapsSearchUrl(`${cityLabel} ${rec.mapsQueries.mustSee}`.trim(), coords)}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 font-medium text-stone-800 hover:border-rose-700"
            >
              Maps: Ver zona
            </a>
            <a
              href={buildMapsSearchUrl(`${cityLabel} ${rec.mapsQueries.food}`.trim(), coords)}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 font-medium text-stone-800 hover:border-rose-700"
            >
              Maps: Comer local
            </a>
            <a
              href={buildMapsSearchUrl(`${cityLabel} ${rec.mapsQueries.dinner}`.trim(), coords)}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 font-medium text-stone-800 hover:border-rose-700"
            >
              Maps: Cena / barra
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
