import { useState } from "react";
import {
  ArrowRight,
  Check,
  Clock,
  Compass,
  Gift,
  MapPin,
  Route,
  Snowflake,
  Sparkles,
  Wand2,
} from "lucide-react";
import "./WishMap.css";
import { assetUrl } from "../lib/assetUrl";

type TourRegion = {
  id: string;
  name: string;
  wishes: number;
  delivered: number;
  x: number;
  y: number;
  description: string;
};

type RegionId =
  | "north-america"
  | "europe"
  | "asia-pacific"
  | "south-america"
  | "africa";

type WishMapProps = {
  onNotify: (message: string) => void;
};

const REGIONS: Record<RegionId, TourRegion> = {
  "north-america": {
    id: "north-america",
    name: "North America",
    wishes: 1842,
    delivered: 1518,
    x: 23.2,
    y: 37.5,
    description:
      "Snowy rooftops, twinkling city windows, and a very generous supply of milk and cookies.",
  },
  europe: {
    id: "europe",
    name: "Europe",
    wishes: 2156,
    delivered: 1968,
    x: 52.1,
    y: 34.7,
    description:
      "A little wonder for every cobblestone street, candlelit window, and stocking by the fire.",
  },
  "asia-pacific": {
    id: "asia-pacific",
    name: "Asia Pacific",
    wishes: 2460,
    delivered: 1885,
    x: 77.2,
    y: 43.2,
    description:
      "From mountain villages to summer shores, there’s a special kind of magic waiting here.",
  },
  "south-america": {
    id: "south-america",
    name: "South America",
    wishes: 1185,
    delivered: 842,
    x: 32.5,
    y: 69.6,
    description:
      "Warm December nights, bright neighborhood lights, and wishes as big as the summer sky.",
  },
  africa: {
    id: "africa",
    name: "Africa",
    wishes: 986,
    delivered: 758,
    x: 53.8,
    y: 60.8,
    description:
      "Across bustling cities and wide-open skies, the sleigh has a little joy for every stop.",
  },
};

const REGION_IDS: RegionId[] = [
  "north-america",
  "europe",
  "asia-pacific",
  "south-america",
  "africa",
];

const INITIAL_ROUTE: RegionId[] = [
  "europe",
  "north-america",
  "south-america",
  "africa",
  "asia-pacific",
];

const OPTIMIZED_ROUTE: RegionId[] = [
  "europe",
  "africa",
  "asia-pacific",
  "north-america",
  "south-america",
];

const DEPARTURES = ["00:18", "00:52", "01:21", "01:56", "02:24"];

const ROUTE_PATHS: Record<RegionId, string> = {
  "north-america": "M 500 81 C 405 36, 298 92, 232 210",
  europe: "M 500 81 C 554 102, 567 158, 521 194.32",
  "asia-pacific": "M 500 81 C 660 24, 817 108, 772 241.92",
  "south-america": "M 500 81 C 268 49, 184 289, 325 389.76",
  africa: "M 500 81 C 647 169, 642 287, 538 340.48",
};

const number = (value: number) => value.toLocaleString("en-US");

export function WishMap({ onNotify }: WishMapProps) {
  const [selectedRegionId, setSelectedRegionId] = useState<RegionId>("europe");
  const [optimized, setOptimized] = useState(false);
  const selectedRegion = REGIONS[selectedRegionId];
  const itinerary = optimized ? OPTIMIZED_ROUTE : INITIAL_ROUTE;
  const readiness = Math.round(
    (selectedRegion.delivered / selectedRegion.wishes) * 100,
  );
  const nextDeparture = DEPARTURES[itinerary.indexOf(selectedRegionId)];
  const totalWishes = REGION_IDS.reduce(
    (total, id) => total + REGIONS[id].wishes,
    0,
  );

  function optimizeRoute() {
    if (optimized) return;
    setOptimized(true);
    onNotify("Simulated route optimized — 4,120 stardust miles saved!");
  }

  return (
    <section className="map-page" aria-labelledby="map-page-title">
      <header className="map-page-header">
        <div className="map-heading-copy">
          <p className="map-kicker">
            <Sparkles size={14} aria-hidden="true" />
            A WORLD OF CHRISTMAS MAGIC
          </p>
          <h1 id="map-page-title">Every wish has a destination.</h1>
          <p className="map-page-description">
            One sleigh. A world of little moments. Explore our make-believe
            Christmas Eve route, and find the magic waiting at every stop.
          </p>
        </div>
        <div className="map-date-chip">
          <Snowflake size={20} strokeWidth={1.5} aria-hidden="true" />
          <div>
            <span className="map-date-title">The night before Christmas</span>
            <span className="map-date-caption">Simulated route · Dec 24</span>
          </div>
        </div>
      </header>

      <div className="map-layout">
        <div className="map-main-column">
          <section className="map-world-card" aria-labelledby="map-world-title">
            <header className="map-world-header">
              <div>
                <p className="map-world-kicker">A LITTLE MAGIC, EVERYWHERE</p>
                <h2 id="map-world-title">The Christmas Eve flight plan</h2>
              </div>
              <span
                className={`map-flight-status${optimized ? " map-flight-status-optimized" : ""}`}
              >
                {optimized ? (
                  <Check size={12} aria-hidden="true" />
                ) : (
                  <span className="map-status-dot" />
                )}
                {optimized ? "Route optimized" : "Ready for takeoff"}
              </span>
            </header>

            <div className="map-canvas">
              <img
                className="map-world-illustration"
                src={assetUrl('illustrations/world-map.svg')}
                alt=""
                draggable={false}
              />
              <svg
                className="map-route-overlay"
                viewBox="0 0 1000 560"
                fill="none"
                aria-hidden="true"
              >
                {REGION_IDS.map((id) => (
                  <path
                    key={id}
                    d={ROUTE_PATHS[id]}
                    className={`map-route-line${selectedRegionId === id ? " map-route-line-selected" : ""}${optimized ? " map-route-line-optimized" : ""}`}
                  />
                ))}
              </svg>

              <div className="map-north-pole">
                <span className="map-pole-symbol">
                  <Snowflake size={17} strokeWidth={1.6} aria-hidden="true" />
                </span>
                <span className="map-pole-label">North Pole</span>
                <span className="map-pole-caption">where it all begins</span>
              </div>

              {REGION_IDS.map((id) => {
                const region = REGIONS[id];
                const selected = selectedRegionId === id;

                return (
                  <button
                    type="button"
                    key={id}
                    className={`map-marker${selected ? " map-marker-selected" : ""}`}
                    style={{ left: `${region.x}%`, top: `${region.y}%` }}
                    onClick={() => setSelectedRegionId(id)}
                    aria-pressed={selected}
                    aria-label={`Explore ${region.name}: ${number(region.wishes)} simulated wishes`}
                    title={region.name}
                  >
                    <span className="map-marker-dot">
                      <span />
                    </span>
                    <span className="map-marker-label">{region.name}</span>
                  </button>
                );
              })}

              <span className="map-canvas-hint">
                <MapPin size={12} aria-hidden="true" />
                Pick a place. Find a little wonder.
              </span>
              <span className="map-compass" aria-hidden="true">
                <span>N</span>
                <Compass size={28} strokeWidth={1} />
              </span>
            </div>

            <footer className="map-world-footer">
              <div className="map-world-stat">
                <Gift size={17} strokeWidth={1.6} aria-hidden="true" />
                <span>
                  <strong>{number(totalWishes)}</strong> little wishes
                </span>
              </div>
              <div className="map-world-stat">
                <Route size={18} strokeWidth={1.6} aria-hidden="true" />
                <span>
                  <strong>{optimized ? "24,520" : "28,640"}</strong> stardust
                  miles
                </span>
              </div>
              <span className="map-world-footer-note">One extraordinary night.</span>
            </footer>
          </section>

          <section className="map-region-card" aria-labelledby="map-region-title">
            <div className="map-region-copy" aria-live="polite" aria-atomic="true">
              <p className="map-region-kicker">
                <MapPin size={12} aria-hidden="true" />
                DESTINATION SPOTLIGHT
              </p>
              <h2 id="map-region-title">{selectedRegion.name}</h2>
              <p className="map-region-description">{selectedRegion.description}</p>
              <div className="map-departure">
                <Clock size={13} aria-hidden="true" />
                Next departure
                <strong>{nextDeparture} UTC</strong>
              </div>
            </div>

            <div className="map-region-numbers">
              <dl className="map-region-stats">
                <div>
                  <dt>Wishes to deliver</dt>
                  <dd>{number(selectedRegion.wishes)}</dd>
                </div>
                <div>
                  <dt>Packed with care</dt>
                  <dd>{number(selectedRegion.delivered)}</dd>
                </div>
              </dl>
              <div className="map-readiness-label">
                <span>Ready for the sleigh</span>
                <strong>{readiness}%</strong>
              </div>
              <div
                className="map-readiness-track"
                role="progressbar"
                aria-label={`${selectedRegion.name} packing readiness`}
                aria-valuenow={readiness}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <span style={{ width: `${readiness}%` }} />
              </div>
              <p className="map-region-footnote">Imaginary wishes. Very real joy.</p>
            </div>
          </section>
        </div>

        <aside className="map-itinerary-card" aria-labelledby="map-itinerary-title">
          <header className="map-itinerary-header">
            <span className="map-itinerary-icon">
              <Compass size={21} strokeWidth={1.5} aria-hidden="true" />
            </span>
            <div>
              <p className="map-itinerary-kicker">THE NIGHT AHEAD</p>
              <h2 id="map-itinerary-title">Santa’s little itinerary</h2>
            </div>
          </header>

          <div className="map-itinerary-subheading">
            <span>6 stops. Countless smiles.</span>
            <span className="map-itinerary-date">DEC 24</span>
          </div>

          <ol className="map-itinerary-list" aria-label="Simulated sleigh stops">
            <li className="map-itinerary-origin">
              <span className="map-step-number map-step-origin">
                <Snowflake size={14} aria-hidden="true" />
              </span>
              <div className="map-stop-copy">
                <strong>North Pole</strong>
                <span>A pocketful of Christmas magic</span>
              </div>
              <span className="map-stop-time">00:00</span>
            </li>
            {itinerary.map((id, index) => {
              const region = REGIONS[id];
              const selected = selectedRegionId === id;

              return (
                <li key={id}>
                  <button
                    type="button"
                    className={`map-itinerary-stop${selected ? " map-itinerary-stop-selected" : ""}`}
                    onClick={() => setSelectedRegionId(id)}
                    aria-pressed={selected}
                  >
                    <span className="map-step-number">
                      {String(index + 2).padStart(2, "0")}
                    </span>
                    <span className="map-stop-copy">
                      <strong>{region.name}</strong>
                      <span>{number(region.wishes)} wishes waiting</span>
                    </span>
                    <span className="map-stop-time">{DEPARTURES[index]}</span>
                    <ArrowRight
                      size={13}
                      className="map-stop-arrow"
                      aria-hidden="true"
                    />
                  </button>
                </li>
              );
            })}
          </ol>

          <div className={`map-route-summary${optimized ? " map-route-summary-optimized" : ""}`}>
            <div className="map-summary-copy" aria-live="polite" aria-atomic="true">
              <p className="map-summary-kicker">
                <Sparkles size={12} aria-hidden="true" />
                {optimized ? "A LIGHTER JOURNEY" : "ROOM FOR A LITTLE MAGIC"}
              </p>
              <p className="map-summary-number">
                {optimized ? "4,120" : "28,640"}
                <span>
                  {optimized ? "stardust miles saved" : "stardust miles to go"}
                </span>
              </p>
              <p className="map-summary-description">
                {optimized
                  ? "Less flying. More time for the little moments. The reindeer approve."
                  : "A clever little shortcut could give the reindeer a lighter night."}
              </p>
            </div>
            <button
              type="button"
              className="map-optimize-button"
              onClick={optimizeRoute}
              disabled={optimized}
            >
              {optimized ? (
                <Check size={16} aria-hidden="true" />
              ) : (
                <Wand2 size={16} aria-hidden="true" />
              )}
              {optimized ? "Route optimized" : "Optimize sleigh route"}
            </button>
          </div>
          <p className="map-simulation-note">
            A playful simulation, not a live tracker.
            <br />
            Actual magic may vary.
          </p>
        </aside>
      </div>
    </section>
  );
}
