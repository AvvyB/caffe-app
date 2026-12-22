import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Plus, Trash2, Coffee, Settings, ShoppingBag, Check, ChevronLeft, Snowflake, Flame, Bell, BellOff, Lock, LogOut, X, Inbox, Sparkles, CandyCane, CakeSlice, Candy, DoorClosed, DoorOpen, Trophy, Crown, Gamepad2, RotateCcw, Thermometer } from 'lucide-react';
import { onSnapshot, setDoc, addDoc, updateDoc, collection, query, where, orderBy, doc, serverTimestamp, increment, runTransaction } from 'firebase/firestore';
import { MENU_DOC, db } from './firebase';
import { pushSupported, checkSubscribed, subscribeToPush, unsubscribeFromPush, notifyOrder } from './push';
import { ADMIN_PASSWORD, THEME_NAME } from './config';
import { getTheme } from './themes';

const ADMIN_AUTH_KEY = 'caffe-admin-ok';

// Active theme — driven by THEME_NAME in config.js
const THEME = getTheme(THEME_NAME);
const COLORS = THEME.colors;
const FONTS_LINK = THEME.fontsLink;

// group: 'featured' drinks are fixed recipes — they skip the add-ons page and
// only ask about whipped cream. Rendered at the top of the drink list.
// Seasonal ones take the theme's card look; year-round ones set their own
// tag/card so they never look seasonal — leave those in when swapping seasons.
const BASE_DRINKS = [
  { id: 'peppermintmocha', name: 'Peppermint Mocha', desc: 'Espresso, rich chocolate, steamed milk, and a cool kick of peppermint', group: 'featured', temps: ['hot', 'iced'], icon: CandyCane },
  {
    id: 'strawberryshortcake', name: 'Strawberry Shortcake Latte',
    desc: 'Dessert first, no fork required. Sweet strawberry and creamy vanilla swirled into a silky latte',
    group: 'featured', temps: ['hot', 'iced'], icon: CakeSlice,
    tag: 'House special', whipDesc: 'Piled high, like any good shortcake',
    card: { bg: 'linear-gradient(135deg, #c93a5a 0%, #a3224a 100%)', text: '#fff5f6', glow: '#e0607c' },
  },
  {
    id: 'caramanilla', name: 'Caramanilla Latte',
    desc: "Caramel or vanilla? Yes. Buttery caramel and smooth vanilla melted into one dreamy latte",
    group: 'featured', temps: ['hot', 'iced'], icon: Candy,
    tag: 'House special', whipDesc: 'Piled high and pillowy',
    card: { bg: 'linear-gradient(135deg, #9c5a22 0%, #744016 100%)', text: '#fff6e6', glow: '#cf8a3e' },
  },
  { id: 'single', name: 'Single Shot', desc: 'One pure shot of espresso', group: 'shots', temps: ['hot'] },
  { id: 'doppio', name: 'Doppio', desc: 'A double shot, twice the depth', group: 'shots', temps: ['hot'] },
  { id: 'americano', name: 'Americano', desc: 'Espresso lengthened with water', group: 'shots', temps: ['hot', 'iced'] },
  { id: 'macchiato', name: 'Macchiato', desc: 'Espresso marked with a dollop of foam', group: 'milk', temps: ['hot', 'iced'] },
  { id: 'cappuccino', name: 'Cappuccino', desc: 'Equal parts espresso, milk, and foam', group: 'milk', temps: ['hot'] },
  { id: 'flatwhite', name: 'Flat White', desc: 'Velvety microfoam over a double shot', group: 'milk', temps: ['hot'] },
  { id: 'latte', name: 'Caffè Latte', desc: 'Smooth espresso with milk', group: 'milk', temps: ['hot', 'iced'] },
  { id: 'breve', name: 'Breve', desc: 'Espresso with half-and-half', group: 'milk', temps: ['hot', 'iced'] },
  { id: 'mocha', name: 'Mocha', desc: 'Espresso, chocolate, and milk', group: 'milk', temps: ['hot', 'iced'] },
  { id: 'frappuccino', name: 'Frappuccino', desc: 'Blended espresso with milk and ice', group: 'milk', temps: ['iced'] },
];

// Final drink list: base + any theme-exclusive drinks
const ESPRESSO_BASES = [...BASE_DRINKS, ...(THEME.exclusiveDrinks || [])];

const DEFAULT_ADDONS = {
  syrups: [
    { id: 's1', name: 'Vanilla', price: 0.75 },
    { id: 's2', name: 'French Vanilla', price: 0.75 },
    { id: 's3', name: 'Salted Caramel', price: 0.75 },
    { id: 's4', name: 'Hazelnut', price: 0.75 },
  ],
  spices: [
    { id: 'sp1', name: 'Pumpkin Spice', price: 0.75 },
    { id: 'sp2', name: 'Cinnamon', price: 0.5 },
  ],
  extras: [
    { id: 'e1', name: 'Extra Shot', price: 1.25 },
    { id: 'e2', name: 'Whipped Cream', price: 0.5 },
  ],
};

const CATEGORY_LABELS = {
  syrups: 'Syrups',
  spices: 'Spice & Seasonal',
  extras: 'Extras',
};

// Sweetness slider — discrete modes, each maps to a pump count
const SWEETNESS_MODES = [
  { id: 'perfect', label: 'Slightly Sweetened', pumps: 1 },
  { id: 'notbad', label: 'Not a bad choice', pumps: 1.5 },
  { id: 'over', label: 'Over sweetened', pumps: 2 },
  { id: 'disgusting', label: 'Disgusting', pumps: 2.5 },
];

const pumpLabel = (pumps) => `${pumps} pump${pumps === 1 ? '' : 's'}`;

// The sweetness slider only applies to a real, sweetened syrup choice
const sweetenedSyrup = (selected, addons) => {
  const syrup = addons.syrups?.find((s) => selected.syrups.includes(s.id));
  return syrup && syrup.name !== 'Unsweetened' ? syrup : null;
};

// Readable list of chosen add-ons; the syrup carries its pump count when sweetened
const buildAddonsList = (selected, addons, sweetness) => {
  const list = [];
  ['syrups', 'spices', 'extras'].forEach((cat) => {
    selected[cat].forEach((id) => {
      const item = addons[cat]?.find((a) => a.id === id);
      if (!item) return;
      if (cat === 'syrups' && item.name !== 'Unsweetened') {
        list.push(`${item.name} · ${pumpLabel(SWEETNESS_MODES[sweetness].pumps)}`);
      } else {
        list.push(item.name);
      }
    });
  });
  return list;
};

export default function App() {
  const [view, setView] = useState('order');
  const [addons, setAddons] = useState(DEFAULT_ADDONS);
  const [loading, setLoading] = useState(true);

  // Intro splash: spin the cup until the menu is loaded (min 1.5s, max 4s),
  // then burst it into leaves and fade the overlay away.
  const [intro, setIntro] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? null : 'spin'
  );
  const [introMinDone, setIntroMinDone] = useState(false);
  const [introForce, setIntroForce] = useState(false);
  useEffect(() => {
    const a = setTimeout(() => setIntroMinDone(true), 1500);
    const b = setTimeout(() => setIntroForce(true), 4000);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, []);
  useEffect(() => {
    if (intro !== 'spin') return;
    if ((introMinDone && !loading) || introForce) setIntro('burst');
  }, [intro, introMinDone, loading, introForce]);
  useEffect(() => {
    if (intro !== 'burst') return;
    const t = setTimeout(() => setIntro(null), 1100);
    return () => clearTimeout(t);
  }, [intro]);
  const [temp, setTemp] = useState(null);
  const [base, setBase] = useState(null);
  const [selected, setSelected] = useState({ syrups: [], spices: [], extras: [] });
  const [sweetness, setSweetness] = useState(0);
  const [orderPlaced, setOrderPlaced] = useState(false);
  const [askingName, setAskingName] = useState(false);
  const [decaf, setDecaf] = useState(false);
  const [whip, setWhip] = useState(null); // featured drinks only: true / false / null (unanswered)
  const [shopClosed, setShopClosed] = useState(null); // null until first snapshot
  const [orderName, setOrderName] = useState('');
  const [sleigh, setSleigh] = useState(false);
  const [toast, setToast] = useState(null);
  const logoTaps = useRef([]);

  const tapLogo = () => {
    if (!COLORS.snow) return;
    const now = Date.now();
    logoTaps.current = [...logoTaps.current.filter((t) => now - t < 2000), now];
    if (logoTaps.current.length >= 5) { logoTaps.current = []; setSleigh(true); }
  };

  const catchGoldenFlake = () => {
    let n = 1;
    try {
      n = (parseInt(localStorage.getItem(GOLDEN_KEY), 10) || 0) + 1;
      localStorage.setItem(GOLDEN_KEY, String(n));
    } catch (e) {}
    setToast(n === 1 ? '✨ You caught a golden snowflake!' : `✨ Golden snowflake #${n}. Show-off.`);
  };

  // Match the browser chrome / iOS status-bar area to the active theme so the
  // top of the screen doesn't show a mismatched bar (index.html hardcodes the
  // default cream; override it here with the theme's page color).
  useEffect(() => {
    document.body.style.background = COLORS.paper;
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'theme-color');
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', COLORS.paper);
  }, []);

  // Realtime sync from Firebase
  useEffect(() => {
    const unsub = onSnapshot(
      MENU_DOC,
      (snap) => {
        if (snap.exists()) {
          setAddons({ ...DEFAULT_ADDONS, ...snap.data() });
        } else if (!snap.metadata.fromCache) {
          // Doc is genuinely missing on the SERVER (true first run) — seed defaults.
          // Guard against cache-miss snapshots: onSnapshot also fires from the local
          // cache, where an existing server doc can look non-existent. Seeding on that
          // false negative would overwrite the real saved menu with the defaults.
          setDoc(MENU_DOC, DEFAULT_ADDONS).catch(console.error);
        }
        setLoading(false);
      },
      (err) => {
        console.error('Firebase error:', err);
        setLoading(false);
      }
    );
    return unsub;
  }, []);

  useEffect(() => onSnapshot(
    SHOP_DOC,
    (snap) => setShopClosed(snap.exists() ? !!snap.data().closed : false),
    (err) => { console.error('shop listen failed', err); setShopClosed(false); }
  ), []);

  const saveMenu = async (next) => {
    setAddons(next);
    try {
      await setDoc(MENU_DOC, next);
    } catch (e) {
      console.error('save failed', e);
      alert('Could not save. Check your Firebase setup.');
    }
  };

  const toggleSelected = (cat, id) => {
    setSelected((s) => {
      const has = s[cat].includes(id);
      // Syrups are single-select — picking one replaces any previous choice
      if (cat === 'syrups') return { ...s, syrups: has ? [] : [id] };
      return { ...s, [cat]: has ? s[cat].filter((x) => x !== id) : [...s[cat], id] };
    });
  };

  const baseObj = ESPRESSO_BASES.find((b) => b.id === base);
  const isFeatured = baseObj?.group === 'featured';

  // Step 1 — user tapped "Place order" — open the name sheet
  const requestPlaceOrder = () => setAskingName(true);

  // Step 2 — name confirmed — save to Firestore, send notification, show success
  const submitOrder = async (customerName) => {
    const trimmed = (customerName || '').trim() || 'Anonymous';

    // Build readable strings
    const tempLabel = temp ? temp.charAt(0).toUpperCase() + temp.slice(1) : '';
    const addonsList = isFeatured
      ? (whip ? ['Whipped Cream'] : [])
      : buildAddonsList(selected, addons, sweetness);
    const decafLabel = decaf ? 'Decaf ' : '';
    const orderText = `${tempLabel} ${decafLabel}${baseObj?.name || ''}${addonsList.length ? ' · ' + addonsList.join(', ') : ''}`.trim();

    // Primary path: hand the whole order to the server, which saves it AND
    // sends the push itself — so the notification no longer depends on this
    // browser staying alive. `keepalive` lets the request finish even if the
    // tab is closed right after ordering; one retry covers a transient blip.
    const orderPayload = {
      order: {
        customerName: trimmed,
        temp,
        decaf,
        drink: baseObj?.name || '',
        addons: addonsList,
        summary: orderText,
      },
      notify: { title: THEME.notifyTitle, body: `${trimmed} — ${orderText}` },
    };

    let serverOk = false;
    for (let attempt = 0; attempt < 2 && !serverOk; attempt++) {
      try {
        const res = await fetch('/api/order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          keepalive: true,
          body: JSON.stringify(orderPayload),
        });
        serverOk = res.ok;
      } catch (e) {
        console.error(`order submit attempt ${attempt + 1} failed`, e);
      }
    }

    // Fallback: if the server endpoint was unreachable, save the order
    // client-side (resilient/offline-queued) and fire the old notify path so
    // the order is never silently lost.
    if (!serverOk) {
      try {
        await addDoc(collection(db, 'orders'), {
          customerName: trimmed,
          temp,
          decaf,
          drink: baseObj?.name || '',
          addons: addonsList,
          summary: orderText,
          status: 'open',
          createdAt: serverTimestamp(),
        });
        // Note: the all-time counter is bumped when the order is marked Done,
        // not at placement — see completeOrder in OpenOrders.
      } catch (e) {
        console.error('order save fallback failed', e);
      }
      notifyOrder(`${trimmed} — ${orderText}`, THEME.notifyTitle);
    }

    setOrderName(trimmed);
    setAskingName(false);
    setOrderPlaced(true);
    setTimeout(() => {
      setOrderPlaced(false);
      setTemp(null);
      setBase(null);
      setDecaf(false);
      setWhip(null);
      setSelected({ syrups: [], spices: [], extras: [] });
      setSweetness(0);
    }, 3500);
  };

  return (
    <div
      style={{
        minHeight: '100dvh',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        overflowX: 'hidden',
        background: COLORS.paper,
        fontFamily: THEME.sansFont,
        color: COLORS.espresso,
        backgroundImage: COLORS.starfield
          ? `radial-gradient(1px 1px at 20% 30%, #fff, transparent), radial-gradient(1px 1px at 75% 65%, #fff, transparent), radial-gradient(1px 1px at 35% 80%, #fff8, transparent), radial-gradient(2px 2px at 85% 15%, #fff, transparent), radial-gradient(1px 1px at 60% 40%, #fff6, transparent), radial-gradient(1px 1px at 10% 70%, #fffa, transparent), radial-gradient(2px 2px at 90% 50%, #fff, transparent), radial-gradient(1px 1px at 50% 10%, #fff7, transparent), radial-gradient(1px 1px at 25% 55%, #fff8, transparent), radial-gradient(1px 1px at 70% 90%, #fff6, transparent), radial-gradient(circle at 50% 50%, ${COLORS.copper}10 0%, transparent 60%)`
          : `radial-gradient(circle at 20% 10%, ${COLORS.creamDark}55 0%, transparent 50%), radial-gradient(circle at 80% 90%, ${COLORS.copper}15 0%, transparent 40%)`,
        backgroundAttachment: 'fixed',
        backgroundSize: COLORS.starfield ? '100% 100%' : 'auto',
      }}
    >
      <link rel="stylesheet" href={FONTS_LINK} />
      <style>{`
        @keyframes fadeUp {
          from { opacity: 0; transform: translateY(12px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes popIn {
          0%   { opacity: 0; transform: scale(0.3); }
          60%  { opacity: 1; transform: scale(1.15); }
          100% { opacity: 1; transform: scale(1); }
        }
        @keyframes ringPulse {
          0%   { opacity: 0.7; transform: scale(0.6); }
          100% { opacity: 0; transform: scale(2.2); }
        }
        @keyframes slideUpSheet {
          from { transform: translateY(100%); }
          to { transform: translateY(0); }
        }
        @keyframes shimmerNew {
          0% { box-shadow: 0 0 0 0 var(--accent, ${COLORS.copper}66); }
          100% { box-shadow: 0 0 0 12px transparent; }
        }
        @keyframes float {
          0%, 100% { transform: translateY(0); }
          50%      { transform: translateY(-4px); }
        }
        @keyframes confettiOut {
          0%   { opacity: 1; transform: translate(0,0) scale(1); }
          100% { opacity: 0; transform: translate(var(--dx), var(--dy)) scale(0.5); }
        }
        @keyframes fwBurst {
          0%   { opacity: 0; transform: translate(0,0) scale(0.3); }
          8%   { opacity: 1; transform: translate(calc(var(--dx) * 0.12), calc(var(--dy) * 0.12)) scale(1); }
          45%  { opacity: 1; transform: translate(var(--dx), var(--dy)) scale(1); }
          75%  { opacity: 0; transform: translate(calc(var(--dx) * 1.18), calc(var(--dy) * 1.18 + 16px)) scale(0.55); }
          100% { opacity: 0; transform: translate(calc(var(--dx) * 1.18), calc(var(--dy) * 1.18 + 16px)) scale(0.5); }
        }
        @keyframes fwFlash {
          0%   { opacity: 0; transform: scale(0.2); }
          5%   { opacity: 1; transform: scale(1); }
          22%  { opacity: 0; transform: scale(1.8); }
          100% { opacity: 0; transform: scale(1.8); }
        }
        @media (prefers-reduced-motion: reduce) {
          .fw-particle, .fw-flash { animation: none !important; opacity: 0 !important; }
        }
        @keyframes pageInRight {
          from { opacity: 0; transform: translateX(28px); }
          to   { opacity: 1; transform: translateX(0); }
        }
        @keyframes pageInLeft {
          from { opacity: 0; transform: translateX(-28px); }
          to   { opacity: 1; transform: translateX(0); }
        }
        @keyframes barIn {
          from { opacity: 0; transform: translateY(100%); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes introSpin {
          from { transform: perspective(320px) rotateY(0deg); }
          to   { transform: perspective(320px) rotateY(360deg); }
        }
        @keyframes introPop {
          0%   { opacity: 1; transform: scale(1); }
          35%  { opacity: 1; transform: scale(1.35); }
          100% { opacity: 0; transform: scale(2.2); }
        }
        @keyframes introBurst {
          0%   { opacity: 0; transform: translate(0, 0) rotate(0deg) scale(0.3); }
          12%  { opacity: 1; }
          100% { opacity: 0; transform: translate(var(--dx), var(--dy)) rotate(var(--spin)) scale(1); }
        }
        @keyframes introFade {
          from { opacity: 1; }
          to   { opacity: 0; }
        }
        @keyframes leafFall {
          from { transform: translate3d(0, -8vh, 0) rotate(0deg); }
          to   { transform: translate3d(var(--drift), 108vh, 0) rotate(var(--spin)); }
        }
        @keyframes leafSway {
          from { transform: translateX(-10px) rotate(-18deg); }
          to   { transform: translateX(10px) rotate(18deg); }
        }
        @keyframes sheen {
          0%, 60% { transform: translateX(0); }
          100%    { transform: translateX(350%); }
        }
        @keyframes sleighFly {
          from { transform: translate3d(-100%, 10px, 0); }
          50%  { transform: translate3d(calc(50vw - 50%), -18px, 0); }
          to   { transform: translate3d(100vw, 6px, 0); }
        }
        @keyframes toastIn {
          from { opacity: 0; transform: translate(-50%, -12px) scale(0.9); }
          to   { opacity: 1; transform: translate(-50%, 0) scale(1); }
        }
        @media (prefers-reduced-motion: reduce) {
          .leaf-layer, .snow-layer { display: none; }
          .featured-sheen { display: none; }
        }
        .step-enter { animation: fadeUp 0.45s ease-out both; }
        .new-order { animation: fadeUp 0.45s ease-out both, shimmerNew 1.2s ease-out 0.1s both; }
        button { transition: transform 0.12s ease-out, background 0.18s ease-out, color 0.18s ease-out, border-color 0.18s ease-out; }
        button:active { transform: scale(0.97); }
        .chip { transition: background 0.18s ease-out, color 0.18s ease-out, border-color 0.18s ease-out; }
        .sweet-slider { -webkit-appearance: none; appearance: none; width: 100%; height: 40px; margin: 0; background: transparent; cursor: pointer; touch-action: none; }
        .sweet-slider:focus { outline: none; }
        .sweet-slider::-webkit-slider-runnable-track { height: 6px; border-radius: 999px; background: ${COLORS.copper}33; }
        .sweet-slider::-moz-range-track { height: 6px; border-radius: 999px; background: ${COLORS.copper}33; }
        .sweet-slider::-webkit-slider-thumb { -webkit-appearance: none; appearance: none; width: 30px; height: 30px; margin-top: -12px; border-radius: 50%; background: ${COLORS.copper}; border: 3px solid ${COLORS.paper}; box-shadow: 0 1px 5px rgba(0,0,0,0.28); }
        .sweet-slider::-moz-range-thumb { width: 30px; height: 30px; border-radius: 50%; background: ${COLORS.copper}; border: 3px solid ${COLORS.paper}; box-shadow: 0 1px 5px rgba(0,0,0,0.28); }
      `}</style>

      {/* Fireworks night sky (4th of July theme) */}
      {COLORS.fireworks && (() => {
        const bursts = [
          { x: '16%', y: '20%', count: 16, radius: 64, dur: 2.6, delay: 0.0, color: COLORS.copperDark },
          { x: '78%', y: '16%', count: 18, radius: 76, dur: 3.0, delay: 0.7, color: COLORS.ice },
          { x: '50%', y: '12%', count: 20, radius: 84, dur: 2.8, delay: 1.4, color: '#ffffff' },
          { x: '30%', y: '30%', count: 14, radius: 58, dur: 2.4, delay: 2.1, color: '#ffd95a' },
          { x: '86%', y: '34%', count: 16, radius: 68, dur: 3.2, delay: 1.0, color: COLORS.copper },
          { x: '64%', y: '28%', count: 18, radius: 72, dur: 2.7, delay: 2.6, color: COLORS.ice },
        ];
        return (
          <div aria-hidden style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 0, overflow: 'hidden' }}>
            {bursts.map((b, bi) => (
              <div key={bi} style={{ position: 'absolute', left: b.x, top: b.y, width: 0, height: 0 }}>
                <span
                  className="fw-flash"
                  style={{
                    position: 'absolute',
                    left: -7,
                    top: -7,
                    width: 14,
                    height: 14,
                    borderRadius: '50%',
                    background: b.color,
                    boxShadow: `0 0 18px 6px ${b.color}`,
                    animation: `fwFlash ${b.dur}s ease-out ${b.delay}s infinite`,
                  }}
                />
                {Array.from({ length: b.count }).map((_, i) => {
                  const angle = (Math.PI * 2 * i) / b.count;
                  const dx = Math.cos(angle) * b.radius;
                  const dy = Math.sin(angle) * b.radius;
                  return (
                    <span
                      key={i}
                      className="fw-particle"
                      style={{
                        position: 'absolute',
                        left: -2.5,
                        top: -2.5,
                        width: 5,
                        height: 5,
                        borderRadius: '50%',
                        background: b.color,
                        boxShadow: `0 0 6px ${b.color}`,
                        '--dx': `${dx}px`,
                        '--dy': `${dy}px`,
                        animation: `fwBurst ${b.dur}s ease-out ${b.delay}s infinite`,
                      }}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        );
      })()}

      {COLORS.leaves && !askingName && <FallingLeaves />}
      {COLORS.snow && !askingName && <FallingSnow />}
      {COLORS.snow && !askingName && view === 'order' && !intro && <GoldenFlake onCatch={catchGoldenFlake} />}
      {sleigh && <SleighFlyby onDone={() => setSleigh(false)} />}
      {toast && <Toast message={toast} onDone={() => setToast(null)} />}
      {intro && <IntroSplash phase={intro} />}

      {/* Header */}
      <header
        style={{
          padding: 'calc(10px + env(safe-area-inset-top)) 20px 10px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: `1px solid ${COLORS.espresso}15`,
          flexShrink: 0,
          position: 'sticky',
          top: 0,
          zIndex: 20,
          background: `${COLORS.paper}f2`,
          backdropFilter: 'blur(12px)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div
            onClick={tapLogo}
            style={{
              WebkitTapHighlightColor: 'transparent',
              cursor: COLORS.snow ? 'pointer' : 'default',
              width: 32,
              height: 32,
              borderRadius: '50%',
              background: COLORS.ctaBg,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Coffee size={16} color={COLORS.ctaText} />
          </div>
          <div>
            <div style={{ fontFamily: THEME.serifFont, fontWeight: 600, fontSize: 20, lineHeight: 1, letterSpacing: '-0.02em' }}>
              {THEME.brandName}
            </div>
            <div style={{ fontFamily: THEME.monoFont, fontSize: 9, letterSpacing: '0.2em', color: COLORS.copperDark, textTransform: 'uppercase', marginTop: 2 }}>
              {COLORS.snow && isChristmasDay() ? 'Merry Christmas!' : THEME.tagline}
            </div>
          </div>
        </div>
        <button
          onClick={() => setView(view === 'order' ? 'admin' : 'order')}
          style={{
            padding: '8px 12px',
            borderRadius: 999,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 12,
            fontWeight: 500,
            background: view === 'admin' ? COLORS.selectedBg : 'transparent',
            color: view === 'admin' ? COLORS.selectedText : COLORS.espresso,
            border: `1px solid ${COLORS.espresso}30`,
            cursor: 'pointer',
            fontFamily: 'inherit',
          }}
        >
          {view === 'order' ? (
            <>
              <Settings size={13} /> Menu
            </>
          ) : (
            <>
              <ChevronLeft size={13} /> Order
            </>
          )}
        </button>
      </header>

      <div style={{ position: 'relative', zIndex: 1, flex: 1, display: 'flex', flexDirection: 'column' }}>
        {loading || shopClosed === null ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '128px 0', color: COLORS.copperDark }}>
            <div style={{ fontFamily: THEME.monoFont, fontSize: 11, letterSpacing: '0.2em' }}>
              {THEME.brewingLabel}
            </div>
          </div>
        ) : view === 'order' && shopClosed ? (
          <ClosedView />
        ) : view === 'order' ? (
          <OrderView {...{ temp, setTemp, base, setBase, addons, selected, setSelected, toggleSelected, sweetness, setSweetness, baseObj, decaf, setDecaf, whip, setWhip, requestPlaceOrder, submitOrder, askingName, setAskingName, orderPlaced, orderName }} />
        ) : (
          <AdminView addons={addons} saveMenu={saveMenu} />
        )}
      </div>
    </div>
  );
}

function OrderView({ temp, setTemp, base, setBase, addons, selected, setSelected, toggleSelected, sweetness, setSweetness, baseObj, decaf, setDecaf, whip, setWhip, requestPlaceOrder, submitOrder, askingName, setAskingName, orderPlaced, orderName }) {
  // Paged flow: 0 temp · 1 drink · 2 caffeine · 3 customize (or whipped cream for featured drinks)
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const touch = useRef({ x: 0, y: 0 });

  // Jump back to the first page whenever a fresh order starts (post-success reset)
  useEffect(() => {
    if (!temp && !base) setStep(0);
  }, [temp, base]);

  if (orderPlaced) {
    const egg = COLORS.snow ? NAME_EGGS[(orderName || '').trim().toLowerCase()] : null;
    const xmasDay = COLORS.snow && isChristmasDay();
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '96px 24px', textAlign: 'center', position: 'relative', overflow: 'hidden' }}>
        {/* Confetti — small dots radiating from the check */}
        <div style={{ position: 'absolute', top: '96px', left: '50%', width: 0, height: 0, pointerEvents: 'none' }}>
          {Array.from({ length: 14 }).map((_, i) => {
            const angle = (Math.PI * 2 * i) / 14;
            const dx = Math.cos(angle) * 90;
            const dy = Math.sin(angle) * 90;
            const colors = [COLORS.copper, COLORS.copperDark, COLORS.ice, COLORS.ctaBg];
            return (
              <span
                key={i}
                style={{
                  position: 'absolute',
                  top: 40,
                  left: 0,
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: colors[i % colors.length],
                  '--dx': `${dx}px`,
                  '--dy': `${dy}px`,
                  animation: `confettiOut 0.9s ease-out ${0.15 + (i * 0.02)}s both`,
                }}
              />
            );
          })}
        </div>

        {/* Pulsing ring behind the check */}
        <div style={{ position: 'relative', marginBottom: 24 }}>
          <div style={{
            position: 'absolute',
            inset: 0,
            borderRadius: '50%',
            background: COLORS.ctaBg,
            animation: 'ringPulse 0.9s ease-out 0.1s both',
          }} />
          <div style={{
            width: 80, height: 80, borderRadius: '50%',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: COLORS.ctaBg,
            animation: 'popIn 0.6s cubic-bezier(0.34, 1.56, 0.64, 1) both',
            position: 'relative',
          }}>
            <Check size={36} color={COLORS.ctaText} strokeWidth={2.5} />
          </div>
        </div>

        <h2 style={{
          fontFamily: THEME.serifFont, fontSize: 32, fontWeight: 500, letterSpacing: '-0.02em', lineHeight: 1.1, margin: 0,
          animation: 'fadeUp 0.5s ease-out 0.35s both',
        }}>
          {egg ? egg[0] : xmasDay ? 'Merry Christmas!' : 'Your order is in.'}
        </h2>
        <p style={{
          marginTop: 12, fontSize: 14, opacity: 0.7,
          animation: 'fadeUp 0.5s ease-out 0.5s both',
        }}>{egg ? egg[1] : xmasDay ? "Your order's in. We'll have it ready in a few minutes." : "We'll have it ready in a few minutes."}</p>
        <div style={{
          marginTop: 24, padding: '8px 16px', borderRadius: 999,
          fontFamily: THEME.monoFont, fontSize: 11, letterSpacing: '0.2em',
          background: COLORS.selectedBg, color: COLORS.selectedText, border: `1px solid ${COLORS.copper}40`,
          animation: 'fadeUp 0.5s ease-out 0.65s both',
        }}>
          {temp?.toUpperCase()} {decaf ? 'DECAF ' : ''}{baseObj?.name.toUpperCase()}
        </div>
      </div>
    );
  }

  const featuredBases = ESPRESSO_BASES.filter((b) => b.group === 'featured' && b.temps.includes(temp));
  const shotBases = ESPRESSO_BASES.filter((b) => b.group === 'shots' && b.temps.includes(temp));
  const milkBases = ESPRESSO_BASES.filter((b) => b.group === 'milk' && b.temps.includes(temp));
  const isFeatured = baseObj?.group === 'featured';

  const go = (n) => { setDir(n > step ? 1 : -1); setStep(n); };
  const back = () => go(step - 1);

  // Auto-advance, but pause briefly so the tapped option's highlight is visible
  const advance = (n) => setTimeout(() => go(n), 170);
  const chooseTemp = (t) => {
    if (base) {
      const stillValid = ESPRESSO_BASES.find((b) => b.id === base)?.temps.includes(t);
      if (!stillValid) setBase(null);
    }
    // Whipped cream isn't offered on hot drinks — drop it if switching to hot
    if (t === 'hot') {
      const whipIds = (addons.extras || []).filter((e) => e.name === 'Whipped Cream').map((e) => e.id);
      if (whipIds.length) {
        setSelected((s) => ({ ...s, extras: s.extras.filter((id) => !whipIds.includes(id)) }));
      }
    }
    setTemp(t);
    advance(1);
  };
  const chooseBase = (id) => {
    const featured = ESPRESSO_BASES.find((b) => b.id === id)?.group === 'featured';
    setBase(id);
    if (featured) {
      // Featured drinks are fixed recipes — drop any add-on picks
      setSelected({ syrups: [], spices: [], extras: [] });
      setSweetness(0);
    } else {
      setWhip(null);
      // Mocha hides syrups & spices — drop any earlier picks so they don't ride along
      if (id === 'mocha') {
        setSelected((s) => ({ ...s, syrups: [], spices: [] }));
        setSweetness(0);
      }
    }
    advance(2);
  };
  const chooseCaffeine = (v) => { setDecaf(v); advance(3); };

  // Swipe right to go back a page
  const onTouchStart = (e) => {
    const t = e.touches[0];
    touch.current = { x: t.clientX, y: t.clientY };
  };
  const onTouchEnd = (e) => {
    const t = e.changedTouches[0];
    const dx = t.clientX - touch.current.x;
    const dy = t.clientY - touch.current.y;
    if (step > 0 && dx > 70 && Math.abs(dx) > Math.abs(dy) * 1.8) back();
  };

  const STEP_LABELS = ['01 · Hot or iced', '02 · Choose your drink', '03 · Caffeine', isFeatured ? '04 · Whipped cream?' : '04 · Make it yours'];

  return (
    <div
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        padding: step === 3 ? '20px 20px 128px' : '20px 20px 40px',
      }}
    >
      {/* Segmented progress */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 22 }}>
        {[0, 1, 2, 3].map((i) => (
          <button
            key={i}
            onClick={() => i < step && go(i)}
            aria-label={`Step ${i + 1}`}
            style={{
              height: 4,
              flex: 1,
              borderRadius: 999,
              border: 'none',
              padding: 0,
              background: i <= step ? COLORS.copper : COLORS.espresso + '20',
              cursor: i < step ? 'pointer' : 'default',
              transition: 'background 0.35s ease',
            }}
          />
        ))}
      </div>

      <div
        key={step}
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          animation: `${dir > 0 ? 'pageInRight' : 'pageInLeft'} 0.45s cubic-bezier(0.33, 1, 0.68, 1) both`,
        }}
      >
        {/* Page header — hero on the first page, back + label after */}
        {step === 0 ? (
          <div style={{ marginBottom: 32 }}>
            <div style={sectionLabelStyle}>{THEME.heroPre}</div>
            <h1 style={{ fontFamily: THEME.serifFont, fontSize: 44, fontWeight: 500, lineHeight: 0.95, letterSpacing: '-0.03em', margin: 0 }}>
              {THEME.heroLine[0]}
              <em
                onClick={COLORS.snow ? () => window.dispatchEvent(new Event(BLIZZARD_EVENT)) : undefined}
                style={{ fontStyle: 'italic', color: COLORS.copperDark, cursor: COLORS.snow ? 'pointer' : undefined, WebkitTapHighlightColor: 'transparent' }}
              >{THEME.heroLine[1]}</em>
              {THEME.heroLine[2]}
            </h1>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 22 }}>
            <button
              onClick={back}
              aria-label="Back"
              style={{
                width: 36, height: 36, borderRadius: '50%',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: COLORS.cream, color: COLORS.espresso,
                border: `1px solid ${COLORS.espresso}15`, cursor: 'pointer', flexShrink: 0,
              }}
            >
              <ChevronLeft size={18} />
            </button>
            <div style={{ ...sectionLabelStyle, marginBottom: 0 }}>{STEP_LABELS[step]}</div>
          </div>
        )}

        {/* Step 0 — temperature */}
        {step === 0 && (
          <>
            <SectionLabel>{STEP_LABELS[0]}</SectionLabel>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              {[
                { t: 'hot', icon: <Flame size={30} />, label: 'Hot', color: COLORS.hotColor },
                { t: 'iced', icon: <Snowflake size={30} />, label: 'Iced', color: COLORS.ice },
              ].map((o, i) => (
                <div key={o.t} style={{ animation: `fadeUp 0.45s ease-out ${i * 80}ms both` }}>
                  <TempButton active={temp === o.t} large onClick={() => chooseTemp(o.t)} icon={o.icon} label={o.label} activeColor={o.color} />
                </div>
              ))}
            </div>
          </>
        )}

        {/* Step 1 — drink */}
        {step === 1 && (
          <>
            {featuredBases.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20 }}>
                {featuredBases.map((b, i) => (
                  <div key={b.id} style={{ animation: `fadeUp 0.4s ease-out ${i * 45}ms both` }}>
                    <FeaturedButton item={b} active={base === b.id} onClick={() => chooseBase(b.id)} />
                  </div>
                ))}
              </div>
            )}
            {shotBases.length > 0 && (
              <>
                <SubLabel>Espresso shots</SubLabel>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
                  {shotBases.map((b, i) => (
                    <div key={b.id} style={{ animation: `fadeUp 0.4s ease-out ${(featuredBases.length + i) * 45}ms both` }}>
                      <BaseButton item={b} active={base === b.id} onClick={() => chooseBase(b.id)} />
                    </div>
                  ))}
                </div>
              </>
            )}
            {milkBases.length > 0 && (
              <>
                <SubLabel>Espresso with milk</SubLabel>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {milkBases.map((b, i) => (
                    <div key={b.id} style={{ animation: `fadeUp 0.4s ease-out ${(featuredBases.length + shotBases.length + i) * 45}ms both` }}>
                      <BaseButton item={b} active={base === b.id} onClick={() => chooseBase(b.id)} />
                    </div>
                  ))}
                </div>
              </>
            )}
          </>
        )}

        {/* Step 2 — caffeine */}
        {step === 2 && (
          <>
            <p style={{ fontSize: 14, opacity: 0.7, marginTop: 0, marginBottom: 18 }}>
              How do you want your {baseObj?.name}?
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {[
                { v: false, label: 'Regular', desc: 'Full caffeine, full lift' },
                { v: true, label: 'Decaf', desc: 'All the flavor, none of the buzz' },
              ].map((o, i) => (
                <div key={o.label} style={{ animation: `fadeUp 0.4s ease-out ${i * 70}ms both` }}>
                  <button
                    onClick={() => chooseCaffeine(o.v)}
                    style={{
                      width: '100%', textAlign: 'left', padding: '16px 18px', borderRadius: 16,
                      background: decaf === o.v ? COLORS.selectedBg : COLORS.cream,
                      color: decaf === o.v ? COLORS.selectedText : COLORS.espresso,
                      border: `1px solid ${decaf === o.v ? COLORS.copper : COLORS.espresso + '15'}`,
                      cursor: 'pointer', fontFamily: 'inherit',
                    }}
                  >
                    <div style={{ fontFamily: THEME.serifFont, fontSize: 18, fontWeight: 500, letterSpacing: '-0.01em' }}>{o.label}</div>
                    <div style={{ fontSize: 12, opacity: 0.7, marginTop: 2 }}>{o.desc}</div>
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {/* Step 3 (featured drinks) — whipped cream, nothing else */}
        {step === 3 && isFeatured && (
          <>
            <p style={{ fontSize: 14, opacity: 0.7, marginTop: 0, marginBottom: 18 }}>
              Top your {baseObj?.name} with whipped cream?
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {[
                { v: true, label: 'Whipped cream', desc: baseObj?.whipDesc || 'Piled high, dusted with spice' },
                { v: false, label: 'No whip', desc: 'Keep it simple' },
              ].map((o, i) => (
                <div key={o.label} style={{ animation: `fadeUp 0.4s ease-out ${i * 70}ms both` }}>
                  <button
                    onClick={() => setWhip(o.v)}
                    style={{
                      width: '100%', textAlign: 'left', padding: '16px 18px', borderRadius: 16,
                      background: whip === o.v ? COLORS.selectedBg : COLORS.cream,
                      color: whip === o.v ? COLORS.selectedText : COLORS.espresso,
                      border: `1px solid ${whip === o.v ? COLORS.copper : COLORS.espresso + '15'}`,
                      cursor: 'pointer', fontFamily: 'inherit',
                    }}
                  >
                    <div style={{ fontFamily: THEME.serifFont, fontSize: 18, fontWeight: 500, letterSpacing: '-0.01em' }}>{o.label}</div>
                    <div style={{ fontSize: 12, opacity: 0.7, marginTop: 2 }}>{o.desc}</div>
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {/* Step 3 — customize (all add-ons on one page) */}
        {step === 3 && !isFeatured && (
          <>
            <p style={{ fontSize: 14, opacity: 0.7, marginTop: 0, marginBottom: 20 }}>
              Optional — tap to add, then place your order.
            </p>
            {/* A mocha is already chocolate-sweet — no syrups or seasonal spices */}
            {(base === 'mocha' ? ['extras'] : ['syrups', 'spices', 'extras']).map((cat, ci) => {
              // Whipped cream isn't offered on hot drinks
              const items = (addons[cat] || []).filter(
                (item) => !(cat === 'extras' && temp === 'hot' && item.name === 'Whipped Cream')
              );
              return items.length > 0 && (
                <div key={cat} style={{ marginBottom: 22, animation: `fadeUp 0.4s ease-out ${ci * 70}ms both` }}>
                  <SubLabel>{CATEGORY_LABELS[cat]}</SubLabel>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {items.map((item) => {
                      const isOn = selected[cat].includes(item.id);
                      return (
                        <button
                          key={item.id}
                          className="chip"
                          onClick={() => toggleSelected(cat, item.id)}
                          style={{
                            padding: '8px 14px',
                            borderRadius: 999,
                            fontSize: 14,
                            fontWeight: 500,
                            background: isOn ? COLORS.copper : 'transparent',
                            color: isOn ? COLORS.paper : COLORS.espresso,
                            border: `1px solid ${isOn ? COLORS.copper : COLORS.espresso + '30'}`,
                            cursor: 'pointer',
                            fontFamily: 'inherit',
                          }}
                        >
                          {item.name}
                        </button>
                      );
                    })}
                  </div>
                  {/* Sweetness lives under the syrup picker, once a sweetened syrup is chosen */}
                  {cat === 'syrups' && sweetenedSyrup(selected, addons) && (
                    <SweetnessSlider value={sweetness} onChange={setSweetness} />
                  )}
                </div>
              );
            })}
          </>
        )}
      </div>

      {step === 3 && (!isFeatured || whip !== null) && (
        <div
          style={{
            position: 'fixed',
            bottom: 0,
            left: 0,
            right: 0,
            padding: '12px 16px calc(12px + env(safe-area-inset-bottom))',
            background: COLORS.paper,
            borderTop: `1px solid ${COLORS.espresso}15`,
            backdropFilter: 'blur(10px)',
            animation: 'barIn 0.4s cubic-bezier(0.16, 1, 0.3, 1) both',
          }}
        >
          <button
            onClick={requestPlaceOrder}
            style={{
              width: '100%',
              padding: '14px 20px',
              borderRadius: 16,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              background: COLORS.ctaBg,
              color: COLORS.ctaText,
              border: 'none',
              cursor: 'pointer',
              fontFamily: 'inherit',
              fontWeight: 600,
            }}
          >
            <ShoppingBag size={16} />
            <span style={{ fontWeight: 500, fontSize: 14 }}>Place order</span>
          </button>
        </div>
      )}

      {askingName && (
        <NameSheet
          orderSummary={`${temp ? temp[0].toUpperCase() + temp.slice(1) : ''} ${decaf ? 'Decaf ' : ''}${baseObj?.name || ''}`.trim()}
          orderAddons={isFeatured ? (whip ? ['Whipped Cream'] : []) : buildAddonsList(selected, addons, sweetness)}
          onCancel={() => setAskingName(false)}
          onConfirm={submitOrder}
        />
      )}
    </div>
  );
}

function NameSheet({ orderSummary, orderAddons = [], onCancel, onConfirm }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  // Lock page scroll behind the sheet (iOS ignores overflow:hidden, so pin the
  // body with position:fixed and restore the scroll position on close).
  useEffect(() => {
    const body = document.body;
    const scrollY = window.scrollY;
    const prev = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
    };
    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.width = '100%';
    return () => {
      body.style.position = prev.position;
      body.style.top = prev.top;
      body.style.left = prev.left;
      body.style.right = prev.right;
      body.style.width = prev.width;
      window.scrollTo(0, scrollY);
    };
  }, []);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    await onConfirm(name);
  };

  return (
    <div
      onClick={onCancel}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(26, 15, 8, 0.55)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        zIndex: 100,
        backdropFilter: 'blur(4px)',
        animation: 'fadeIn 0.25s ease-out both',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 500,
          background: COLORS.paper,
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          padding: '24px 20px calc(24px + env(safe-area-inset-bottom))',
          boxShadow: '0 -10px 40px rgba(0,0,0,0.2)',
          animation: 'slideUpSheet 0.32s cubic-bezier(0.16, 1, 0.3, 1) both',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
          <div style={{ flex: 1 }}>
            <div style={sectionLabelStyle}>— Last step</div>
            <h2 style={{ fontFamily: THEME.serifFont, fontSize: 28, fontWeight: 500, lineHeight: 1, letterSpacing: '-0.02em', margin: 0 }}>
              What's your <em style={{ fontStyle: 'italic', color: COLORS.copperDark }}>name</em>?
            </h2>
            <div style={{
              marginTop: 12,
              padding: '10px 14px',
              borderRadius: 12,
              background: COLORS.cream,
              border: `1px solid ${COLORS.espresso}10`,
            }}>
              <div style={{ fontFamily: THEME.serifFont, fontSize: 16, fontWeight: 500, letterSpacing: '-0.01em' }}>
                {orderSummary}
              </div>
              {orderAddons.length > 0 && (
                <div style={{ fontSize: 12, opacity: 0.7, marginTop: 4 }}>
                  {orderAddons.join(' · ')}
                </div>
              )}
            </div>
          </div>
          <button
            onClick={onCancel}
            style={{
              width: 32, height: 32, borderRadius: '50%',
              background: COLORS.cream,
              color: COLORS.espressoLight,
              border: 'none',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <X size={16} />
          </button>
        </div>

        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && name.trim()) submit(); }}
          placeholder="First name"
          maxLength={40}
          style={{
            width: '100%',
            padding: '14px 16px',
            borderRadius: 14,
            fontSize: 16,
            outline: 'none',
            background: COLORS.cream,
            color: COLORS.espresso,
            border: `1px solid ${COLORS.espresso}20`,
            fontFamily: THEME.sansFont,
            marginBottom: 12,
            boxSizing: 'border-box',
          }}
        />

        <button
          onClick={submit}
          disabled={!name.trim() || busy}
          style={{
            width: '100%',
            padding: '14px 20px',
            borderRadius: 14,
            fontSize: 14,
            fontWeight: 600,
            background: COLORS.ctaBg,
            color: COLORS.ctaText,
            border: 'none',
            cursor: (!name.trim() || busy) ? 'not-allowed' : 'pointer',
            opacity: (!name.trim() || busy) ? 0.4 : 1,
            fontFamily: 'inherit',
          }}
        >
          {busy ? 'Sending...' : 'Confirm order'}
        </button>
      </div>
    </div>
  );
}

function TempButton({ active, onClick, icon, label, activeColor, large }) {
  return (
    <button
      onClick={onClick}
      style={{
        width: '100%',
        boxSizing: 'border-box',
        padding: large ? '40px 0' : '20px 0',
        borderRadius: 18,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: large ? 14 : 8,
        background: active ? activeColor : COLORS.cream,
        color: active ? COLORS.paper : COLORS.espresso,
        border: `1px solid ${active ? activeColor : COLORS.espresso + '15'}`,
        cursor: 'pointer',
        fontFamily: 'inherit',
        boxShadow: large ? `0 4px 16px ${COLORS.espresso}0c` : 'none',
      }}
    >
      {icon}
      <span style={{ fontFamily: THEME.serifFont, fontSize: large ? 22 : 17, fontWeight: 500, letterSpacing: '-0.01em' }}>{label}</span>
    </button>
  );
}

function BaseButton({ item, active, onClick }) {
  return (
    <button
      onClick={onClick}
      style={{
        width: '100%',
        textAlign: 'left',
        padding: '14px 16px',
        borderRadius: 16,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        background: active ? COLORS.selectedBg : COLORS.cream,
        color: active ? COLORS.selectedText : COLORS.espresso,
        border: `1px solid ${active ? COLORS.copper : COLORS.espresso + '15'}`,
        cursor: 'pointer',
        fontFamily: 'inherit',
      }}
    >
      <div style={{ flex: 1 }}>
        <div style={{ fontFamily: THEME.serifFont, fontSize: 17, fontWeight: 500, letterSpacing: '-0.01em' }}>{item.name}</div>
        <div style={{ fontSize: 12, opacity: 0.7, marginTop: 2 }}>{item.desc}</div>
      </div>
    </button>
  );
}

// Decorated card for group: 'featured' drinks — gradient, glow, drifting sheen
function FeaturedButton({ item, active, onClick }) {
  const card = item.card || { bg: COLORS.featuredBg, text: COLORS.featuredText, glow: COLORS.featuredGlow };
  return (
    <button
      onClick={onClick}
      style={{
        width: '100%',
        textAlign: 'left',
        padding: '16px 18px',
        borderRadius: 16,
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        background: card.bg,
        color: card.text,
        border: `1px solid ${active ? card.text : card.glow + '80'}`,
        boxShadow: active
          ? `0 0 0 3px ${card.glow}55, 0 8px 24px ${card.glow}40`
          : `0 6px 20px ${card.glow}33`,
        cursor: 'pointer',
        fontFamily: 'inherit',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          width: 44, height: 44, borderRadius: 14, flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: `${card.text}22`,
          border: `1px solid ${card.text}33`,
          animation: 'float 3s ease-in-out infinite',
        }}
      >
        {React.createElement(item.icon || Sparkles, { size: 22 })}
      </div>
      <div style={{ flex: 1, position: 'relative' }}>
        <div style={{ fontFamily: THEME.monoFont, fontSize: 9, letterSpacing: '0.2em', textTransform: 'uppercase', opacity: 0.85, marginBottom: 4, display: 'flex', alignItems: 'center', gap: 5 }}>
          <Sparkles size={10} /> {item.tag || 'Seasonal special'}
        </div>
        <div style={{ fontFamily: THEME.serifFont, fontSize: 19, fontWeight: 600, letterSpacing: '-0.01em' }}>{item.name}</div>
        <div style={{ fontSize: 12, opacity: 0.85, marginTop: 2 }}>{item.desc}</div>
      </div>
      <span
        className="featured-sheen"
        style={{
          position: 'absolute', top: 0, bottom: 0, left: '-40%', width: '40%',
          background: `linear-gradient(100deg, transparent, ${card.text}30, transparent)`,
          animation: 'sheen 3.6s ease-in-out infinite',
          pointerEvents: 'none',
        }}
      />
    </button>
  );
}

// ============================================================
// Christmas: falling snow + hidden easter eggs (only when COLORS.snow)
//   · tap the header logo 5× quickly  → sleigh flyby
//   · tap the italic hero word        → blizzard
//   · catch the golden snowflake      → counted in localStorage
//   · order as Santa / Grinch / etc.  → custom success screen
//   · open it on Dec 25               → Merry Christmas copy
// ============================================================

const BLIZZARD_EVENT = 'caffe:blizzard';
const GOLDEN_KEY = 'caffe-golden-flakes';
const isChristmasDay = () => { const d = new Date(); return d.getMonth() === 11 && d.getDate() === 25; };

const NAME_EGGS = {
  santa: ['Ho ho ho!', 'Milk and cookies are on the house, big guy.'],
  'santa claus': ['Ho ho ho!', 'Milk and cookies are on the house, big guy.'],
  'mrs claus': ['The real boss is here.', "Your order skips the line. Don't tell Santa."],
  grinch: ['Your heart just grew three sizes.', "We'll still make it. Begrudgingly."],
  'the grinch': ['Your heart just grew three sizes.', "We'll still make it. Begrudgingly."],
  rudolph: ['Your nose is glowing.', "Ready before the fog rolls in. You'll guide it home."],
  scrooge: ['Bah, humbug.', "That'll be... kidding. It's free. It's always free."],
  frosty: ['Careful, don\'t melt.', "We'd suggest iced. Obviously."],
  buddy: ['Son of a nutcracker!', 'Made with all four food groups: candy, candy canes, candy corn, and syrup.'],
  elf: ['Back to the workshop!', "Your order's in. Santa's watching your tip jar."],
  kevin: ["You guys give up? Or are you thirsty for more?", 'Order received. Keep the house safe.'],
};

function FallingSnow() {
  const [blizzard, setBlizzard] = useState('off'); // 'off' | 'on' | 'fading'

  useEffect(() => {
    let fade, off;
    const start = () => {
      clearTimeout(fade); clearTimeout(off);
      setBlizzard('on');
      fade = setTimeout(() => setBlizzard('fading'), 7000);
      off = setTimeout(() => setBlizzard('off'), 8500);
    };
    window.addEventListener(BLIZZARD_EVENT, start);
    return () => { window.removeEventListener(BLIZZARD_EVENT, start); clearTimeout(fade); clearTimeout(off); };
  }, []);

  const flakes = useMemo(() => Array.from({ length: 30 }, (_, i) => ({
    left: (i * 37 + 11) % 100,
    icon: i % 4 === 0,
    size: i % 4 === 0 ? 10 + ((i * 3) % 8) : 3 + ((i * 7) % 4),
    duration: 11 + ((i * 5) % 10),
    delay: -((i * 3.7) % 20),
    sway: 2.4 + ((i * 1.3) % 2.2),
    drift: (i % 2 ? 1 : -1) * (15 + ((i * 13) % 45)),
    spin: (i % 2 ? 1 : -1) * (90 + ((i * 47) % 270)),
    opacity: 0.4 + ((i * 3) % 5) * 0.1,
  })), []);

  const storm = useMemo(() => Array.from({ length: 50 }, (_, i) => ({
    left: (i * 23 + 7) % 100,
    icon: i % 3 === 0,
    size: i % 3 === 0 ? 12 + ((i * 5) % 10) : 4 + ((i * 7) % 4),
    duration: 2.6 + ((i * 7) % 20) / 10,
    delay: ((i * 13) % 30) / 10,
    sway: 1 + ((i * 3) % 10) / 10,
    drift: -(60 + ((i * 17) % 120)),
    spin: (i % 2 ? 1 : -1) * (180 + ((i * 47) % 360)),
    opacity: 0.6 + ((i * 3) % 4) * 0.1,
  })), []);

  const renderFlake = (f, i) => (
    <span
      key={i}
      style={{
        position: 'absolute', top: 0, left: `${f.left}%`,
        '--drift': `${f.drift}px`, '--spin': `${f.spin}deg`,
        animation: `leafFall ${f.duration}s linear ${f.delay}s infinite`,
        opacity: f.opacity, willChange: 'transform',
      }}
    >
      <span style={{ display: 'block', animation: `leafSway ${f.sway}s ease-in-out ${f.delay}s infinite alternate` }}>
        {f.icon
          ? <Snowflake size={f.size} color="#ffffff" strokeWidth={1.6} style={{ display: 'block' }} />
          : <span style={{ display: 'block', width: f.size, height: f.size, borderRadius: '50%', background: '#ffffff', boxShadow: '0 0 6px #ffffff99' }} />}
      </span>
    </span>
  );

  return (
    <div aria-hidden className="snow-layer" style={{ position: 'fixed', inset: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: 2 }}>
      {flakes.map(renderFlake)}
      {blizzard !== 'off' && (
        <div style={{ position: 'absolute', inset: 0, opacity: blizzard === 'on' ? 1 : 0, transition: 'opacity 1.4s ease-out', animation: 'fadeIn 0.6s ease-out both' }}>
          {storm.map(renderFlake)}
        </div>
      )}
    </div>
  );
}

// A rare tappable gold flake drifts down every so often.
function GoldenFlake({ onCatch }) {
  const [flake, setFlake] = useState(null);
  const [spawned, setSpawned] = useState(0);

  useEffect(() => {
    if (flake) return;
    const wait = spawned === 0 ? 10000 + Math.random() * 10000 : 40000 + Math.random() * 40000;
    const t = setTimeout(() => {
      setFlake({ id: Date.now(), left: 8 + Math.random() * 74 });
      setSpawned((n) => n + 1);
    }, wait);
    return () => clearTimeout(t);
  }, [flake, spawned]);

  if (!flake) return null;
  return (
    <div className="snow-layer" style={{ position: 'fixed', inset: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: 3 }}>
      <button
        key={flake.id}
        aria-label="Golden snowflake"
        onClick={() => { setFlake(null); onCatch(); }}
        onAnimationEnd={(e) => { if (e.target === e.currentTarget) setFlake(null); }}
        style={{
          position: 'absolute', top: 0, left: `${flake.left}%`,
          width: 48, height: 48, padding: 0, border: 'none', background: 'transparent',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          pointerEvents: 'auto', cursor: 'pointer', WebkitTapHighlightColor: 'transparent',
          '--drift': '40px', '--spin': '540deg',
          animation: 'leafFall 9s linear both',
        }}
      >
        <Snowflake size={24} color="#ffd34d" strokeWidth={2.2} style={{ filter: 'drop-shadow(0 0 6px #ffd34d) drop-shadow(0 0 12px #ffb70088)' }} />
      </button>
    </div>
  );
}

function SleighFlyby({ onDone }) {
  return (
    <div aria-hidden style={{ position: 'fixed', left: 0, right: 0, top: '22%', zIndex: 60, pointerEvents: 'none', overflow: 'hidden', height: 120 }}>
      <div
        onAnimationEnd={onDone}
        style={{ position: 'absolute', left: 0, top: 30, whiteSpace: 'nowrap', fontSize: 38, lineHeight: 1, animation: 'sleighFly 3.4s ease-in-out both' }}
      >
        <span style={{ fontSize: 18, opacity: 0.8 }}>✨✨✨</span>🛷🦌🦌🦌
        <div style={{ fontFamily: THEME.monoFont, fontSize: 12, letterSpacing: '0.3em', color: COLORS.copperDark, marginTop: 8, textTransform: 'uppercase' }}>
          Ho ho ho!
        </div>
      </div>
    </div>
  );
}

function Toast({ message, onDone }) {
  useEffect(() => {
    const t = setTimeout(onDone, 3200);
    return () => clearTimeout(t);
  }, [message]);
  return (
    <div style={{
      position: 'fixed', left: '50%', top: 'calc(72px + env(safe-area-inset-top))', zIndex: 70,
      transform: 'translateX(-50%)', maxWidth: 'calc(100% - 40px)',
      padding: '10px 16px', borderRadius: 999,
      background: COLORS.selectedBg, color: COLORS.selectedText, border: `1px solid ${COLORS.copper}66`,
      boxShadow: '0 8px 24px rgba(0,0,0,0.3)',
      fontSize: 13, fontWeight: 500, textAlign: 'center',
      animation: 'toastIn 0.4s cubic-bezier(0.34, 1.56, 0.64, 1) both',
    }}>
      {message}
    </div>
  );
}

const LEAF_PALETTE = ['#c4612d', '#d9902a', '#8a3b12', '#b5451b', '#e0a83a'];
function LeafShape({ size, color, style }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" style={{ display: 'block', ...style }}>
      <path d="M12 2 C 5.5 6.5, 2.5 13, 12 22 C 21.5 13, 18.5 6.5, 12 2 Z" fill={color} />
      <path d="M12 5 L 12 19" stroke={COLORS.paper} strokeWidth="1" strokeLinecap="round" opacity="0.6" />
    </svg>
  );
}

// Launch overlay: spinning cup badge, then it pops and bursts into leaves
// (or theme-colored dots on themes without leaves) as the overlay fades out.
function IntroSplash({ phase }) {
  const bursting = phase === 'burst';
  const dotColors = [COLORS.copper, COLORS.copperDark, COLORS.ice, COLORS.ctaBg];
  const particles = useMemo(
    () =>
      Array.from({ length: 40 }, (_, i) => {
        const angle = (Math.PI * 2 * i) / 40 + ((i * 0.37) % 0.4);
        const dist = 150 + ((i * 53) % 230);
        return {
          dx: Math.cos(angle) * dist,
          dy: Math.sin(angle) * dist,
          size: 12 + ((i * 7) % 12),
          spin: (i % 2 ? 1 : -1) * (180 + ((i * 47) % 400)),
          delay: ((i * 13) % 14) / 100,
          color: COLORS.leaves ? LEAF_PALETTE[i % LEAF_PALETTE.length] : COLORS.snow ? ['#ffffff', COLORS.ice, COLORS.copper][i % 3] : dotColors[i % dotColors.length],
        };
      }),
    []
  );
  return (
    <div
      aria-hidden
      style={{
        position: 'fixed', inset: 0, zIndex: 100,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: COLORS.paper,
        pointerEvents: bursting ? 'none' : 'auto',
        animation: bursting ? 'introFade 0.7s ease-out 0.3s both' : 'none',
      }}
    >
      <div style={{ position: 'relative', width: 0, height: 0 }}>
        <div
          style={{
            position: 'absolute', left: -44, top: -44, width: 88, height: 88, borderRadius: '50%',
            background: COLORS.ctaBg, display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: `0 12px 32px ${COLORS.espresso}30`,
            animation: bursting
              ? 'introPop 0.55s cubic-bezier(0.34, 1.56, 0.64, 1) both'
              : 'introSpin 1.2s cubic-bezier(0.65, 0, 0.35, 1) infinite',
          }}
        >
          <Coffee size={40} color={COLORS.ctaText} />
        </div>
        {bursting && particles.map((pt, i) => (
          <span
            key={i}
            style={{
              position: 'absolute', left: -pt.size / 2, top: -pt.size / 2,
              '--dx': `${pt.dx}px`, '--dy': `${pt.dy}px`, '--spin': `${pt.spin}deg`,
              animation: `introBurst 0.95s cubic-bezier(0.2, 0.7, 0.3, 1) ${pt.delay}s both`,
              willChange: 'transform, opacity',
            }}
          >
            {COLORS.leaves
              ? <LeafShape size={pt.size} color={pt.color} />
              : COLORS.snow
              ? <Snowflake size={pt.size} color={pt.color} strokeWidth={1.8} style={{ display: 'block' }} />
              : <span style={{ display: 'block', width: pt.size * 0.6, height: pt.size * 0.6, borderRadius: '50%', background: pt.color }} />}
          </span>
        ))}
      </div>
      {!bursting && (
        <div style={{ position: 'absolute', bottom: 'calc(64px + env(safe-area-inset-bottom))', fontFamily: THEME.monoFont, fontSize: 11, letterSpacing: '0.2em', color: COLORS.copperDark, animation: 'fadeIn 0.6s ease-out 0.4s both' }}>
          {THEME.brewingLabel}
        </div>
      )}
    </div>
  );
}

// Subtle falling-leaves layer, enabled by COLORS.leaves in the active theme
function FallingLeaves() {
  const leaves = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => ({
        left: (i * 37 + 11) % 100,
        size: 10 + ((i * 7) % 9),
        duration: 14 + ((i * 5) % 9),
        delay: -((i * 3.7) % 18),
        sway: 2.6 + ((i * 1.3) % 2.2),
        drift: (i % 2 ? 1 : -1) * (20 + ((i * 13) % 50)),
        spin: (i % 2 ? 1 : -1) * (180 + ((i * 47) % 360)),
        color: LEAF_PALETTE[i % LEAF_PALETTE.length],
        opacity: 0.3 + ((i * 3) % 4) * 0.06,
      })),
    []
  );
  return (
    <div aria-hidden className="leaf-layer" style={{ position: 'fixed', inset: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: 2 }}>
      {leaves.map((l, i) => (
        <span
          key={i}
          style={{
            position: 'absolute', top: 0, left: `${l.left}%`,
            '--drift': `${l.drift}px`, '--spin': `${l.spin}deg`,
            animation: `leafFall ${l.duration}s linear ${l.delay}s infinite`,
            opacity: l.opacity, willChange: 'transform',
          }}
        >
          <LeafShape size={l.size} color={l.color} style={{ animation: `leafSway ${l.sway}s ease-in-out ${l.delay}s infinite alternate` }} />
        </span>
      ))}
    </div>
  );
}

function SubLabel({ children }) {
  return (
    <div style={{ fontFamily: THEME.serifFont, fontStyle: 'italic', fontSize: 13, color: COLORS.copperDark, marginBottom: 8, marginTop: 2 }}>
      {children}
    </div>
  );
}

// Discrete sweetness control — drag the slider or tap a stop; each maps to a pump count
function SweetnessSlider({ value, onChange }) {
  const mode = SWEETNESS_MODES[value];
  const last = SWEETNESS_MODES.length - 1;
  return (
    <div
      // Keep slider drags from registering as a page swipe-back gesture
      onTouchStart={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
      style={{
        marginTop: 12,
        padding: '14px 16px',
        borderRadius: 16,
        background: COLORS.cream,
        border: `1px solid ${COLORS.espresso}15`,
        animation: 'fadeUp 0.3s ease-out both',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 10 }}>
        <span style={{ fontFamily: THEME.serifFont, fontStyle: 'italic', fontSize: 16, color: COLORS.espresso }}>
          {mode.label}
        </span>
        <span style={{ fontFamily: THEME.monoFont, fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase', color: COLORS.copperDark }}>
          {pumpLabel(mode.pumps)}
        </span>
      </div>
      <input
        className="sweet-slider"
        type="range"
        min={0}
        max={last}
        step={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label="Sweetness"
      />
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
        {SWEETNESS_MODES.map((m, i) => (
          <button
            key={m.id}
            onClick={() => onChange(i)}
            style={{
              flex: 1,
              background: 'none',
              border: 'none',
              padding: '2px 0',
              cursor: 'pointer',
              fontFamily: THEME.monoFont,
              fontSize: 10,
              textAlign: i === 0 ? 'left' : i === last ? 'right' : 'center',
              color: i === value ? COLORS.copperDark : COLORS.espresso + '70',
              fontWeight: i === value ? 700 : 400,
            }}
          >
            {m.pumps}
          </button>
        ))}
      </div>
    </div>
  );
}

const sectionLabelStyle = {
  fontFamily: THEME.monoFont,
  fontSize: 10,
  letterSpacing: '0.2em',
  color: COLORS.copperDark,
  textTransform: 'uppercase',
  marginBottom: 12,
};

function SectionLabel({ children }) {
  return <div style={sectionLabelStyle}>{children}</div>;
}

function NotifToggle() {
  const [supported, setSupported] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!pushSupported()) {
      setSupported(false);
      return;
    }
    checkSubscribed().then(setEnabled).catch(() => {});
  }, []);

  const toggle = async () => {
    setError(null);
    setBusy(true);
    try {
      if (enabled) {
        await unsubscribeFromPush();
        setEnabled(false);
      } else {
        await subscribeToPush();
        setEnabled(true);
      }
    } catch (e) {
      setError(e.message || String(e));
    } finally {
      setBusy(false);
    }
  };

  if (!supported) {
    return (
      <div style={{
        padding: 14,
        borderRadius: 16,
        marginBottom: 16,
        background: COLORS.cream,
        border: `1px solid ${COLORS.espresso}10`,
        fontSize: 13,
        opacity: 0.8,
      }}>
        Notifications aren't supported on this browser. On iPhone, add {THEME.brandName} to your home screen and open it from there.
      </div>
    );
  }

  return (
    <div style={{
      padding: 14,
      borderRadius: 16,
      marginBottom: 16,
      background: enabled ? COLORS.selectedBg : COLORS.cream,
      color: enabled ? COLORS.selectedText : COLORS.espresso,
      border: `1px solid ${enabled ? COLORS.copper : COLORS.espresso + '10'}`,
      transition: 'all 0.2s',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 }}>
          <div style={{
            width: 36, height: 36, borderRadius: '50%',
            background: enabled ? COLORS.copper : COLORS.paper,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            flexShrink: 0,
          }}>
            {enabled ? <Bell size={16} color={COLORS.ctaText} /> : <BellOff size={16} color={COLORS.espressoLight} />}
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontFamily: THEME.serifFont, fontSize: 15, fontWeight: 500 }}>
              Order alerts
            </div>
            <div style={{ fontSize: 12, opacity: 0.75, marginTop: 2 }}>
              {enabled ? 'On — this device will buzz on each order' : 'Get a notification on each new order'}
            </div>
          </div>
        </div>
        <button
          onClick={toggle}
          disabled={busy}
          style={{
            padding: '8px 14px',
            borderRadius: 999,
            fontSize: 12,
            fontWeight: 600,
            background: enabled ? COLORS.cream : COLORS.ctaBg,
            color: enabled ? COLORS.espresso : COLORS.ctaText,
            border: 'none',
            cursor: busy ? 'wait' : 'pointer',
            opacity: busy ? 0.5 : 1,
            fontFamily: 'inherit',
            flexShrink: 0,
          }}
        >
          {busy ? '...' : enabled ? 'Turn off' : 'Turn on'}
        </button>
      </div>
      {error && (
        <div style={{
          marginTop: 10,
          fontSize: 12,
          padding: '8px 10px',
          borderRadius: 8,
          background: COLORS.danger + '22',
          color: COLORS.danger,
        }}>
          {error}
        </div>
      )}
    </div>
  );
}

function TotalStat() {
  const [total, setTotal] = useState(null);

  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'stats', 'global'),
      (snap) => {
        setTotal(snap.exists() ? (snap.data().totalOrders || 0) : 0);
      },
      (err) => {
        console.error('stats listen failed', err);
        setTotal(0);
      }
    );
    return unsub;
  }, []);

  return (
    <div style={{
      marginBottom: 24,
      padding: '18px 20px',
      borderRadius: 16,
      background: COLORS.selectedBg,
      color: COLORS.selectedText,
      border: `1px solid ${COLORS.copper}40`,
      display: 'flex',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      gap: 16,
    }}>
      <div style={{
        fontFamily: THEME.monoFont,
        fontSize: 10,
        letterSpacing: '0.25em',
        textTransform: 'uppercase',
        opacity: 0.7,
        flex: 1,
      }}>
        Drinks served · all time
      </div>
      <div style={{
        fontFamily: THEME.serifFont,
        fontSize: 36,
        fontWeight: 700,
        letterSpacing: '-0.03em',
        lineHeight: 1,
      }}>
        {total === null ? '—' : total.toLocaleString()}
      </div>
    </div>
  );
}

function OpenOrders() {
  const [orders, setOrders] = useState([]);
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    const q = query(
      collection(db, 'orders'),
      where('status', '==', 'open'),
      orderBy('createdAt', 'desc')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setOrders(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      },
      (err) => {
        console.error('orders listen failed', err);
      }
    );
    return unsub;
  }, []);

  // Marking an order Done is what counts it toward "drinks served · all time".
  const completeOrder = async (id) => {
    setBusyId(id);
    try {
      await updateDoc(doc(db, 'orders', id), {
        status: 'completed',
        completedAt: serverTimestamp(),
      });
      await setDoc(
        doc(db, 'stats', 'global'),
        { totalOrders: increment(1), lastOrderAt: serverTimestamp() },
        { merge: true }
      );
    } catch (e) {
      console.error('complete failed', e);
    } finally {
      setBusyId(null);
    }
  };

  // Removing an order takes it off the list WITHOUT counting it.
  const removeOrder = async (id) => {
    setBusyId(id);
    try {
      await updateDoc(doc(db, 'orders', id), {
        status: 'removed',
        removedAt: serverTimestamp(),
      });
    } catch (e) {
      console.error('remove failed', e);
    } finally {
      setBusyId(null);
    }
  };

  const fmtTime = (ts) => {
    if (!ts || !ts.toDate) return '';
    const d = ts.toDate();
    const now = new Date();
    const diffMs = now - d;
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return d.toLocaleDateString();
  };

  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <div style={sectionLabelStyle}>
          <Inbox size={11} style={{ display: 'inline', marginRight: 6, verticalAlign: '-1px' }} />
          Open orders · {orders.length}
        </div>
      </div>

      {orders.length === 0 ? (
        <div style={{
          textAlign: 'center',
          padding: '28px 16px',
          borderRadius: 16,
          fontSize: 13,
          opacity: 0.6,
          background: COLORS.cream,
          fontStyle: 'italic',
          border: `1px solid ${COLORS.espresso}10`,
        }}>
          No open orders. You're all caught up.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {orders.map((o) => (
            <div
              key={o.id}
              className="step-enter"
              style={{
                padding: '14px 16px',
                borderRadius: 16,
                background: COLORS.selectedBg,
                color: COLORS.selectedText,
                border: `1px solid ${COLORS.copper}40`,
                display: 'flex',
                gap: 12,
                alignItems: 'flex-start',
              }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                  <div style={{ fontFamily: THEME.serifFont, fontSize: 18, fontWeight: 600, letterSpacing: '-0.01em' }}>
                    {o.customerName || 'Anonymous'}
                  </div>
                  <div style={{ fontFamily: THEME.monoFont, fontSize: 10, letterSpacing: '0.15em', opacity: 0.6, textTransform: 'uppercase' }}>
                    {fmtTime(o.createdAt)}
                  </div>
                </div>
                <div style={{ fontSize: 13, opacity: 0.85, lineHeight: 1.4 }}>
                  {o.summary}
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flexShrink: 0, alignSelf: 'flex-start' }}>
                <button
                  onClick={() => completeOrder(o.id)}
                  disabled={busyId === o.id}
                  style={{
                    padding: '8px 14px',
                    borderRadius: 999,
                    fontSize: 12,
                    fontWeight: 500,
                    background: COLORS.copper,
                    color: COLORS.paper,
                    border: 'none',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    cursor: busyId === o.id ? 'wait' : 'pointer',
                    opacity: busyId === o.id ? 0.5 : 1,
                    fontFamily: 'inherit',
                  }}
                >
                  <Check size={13} /> Done
                </button>
                <button
                  onClick={() => removeOrder(o.id)}
                  disabled={busyId === o.id}
                  title="Remove — does not count toward the total"
                  style={{
                    padding: '6px 14px',
                    borderRadius: 999,
                    fontSize: 12,
                    fontWeight: 500,
                    background: 'transparent',
                    color: COLORS.selectedText,
                    border: `1px solid ${COLORS.selectedText}40`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    cursor: busyId === o.id ? 'wait' : 'pointer',
                    opacity: busyId === o.id ? 0.5 : 0.8,
                    fontFamily: 'inherit',
                  }}
                >
                  <Trash2 size={12} /> Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ============================================================
// Closed sign + "make it yourself" barista game
// Shop state and high scores both live under stats/* so the existing
// Firestore rules already cover them.
// ============================================================

const SHOP_DOC = doc(db, 'stats', 'shop');
const SCORES_DOC = doc(db, 'stats', 'highscores');
const MAX_SCORES = 10;
const PLAYER_NAME_KEY = 'caffe-player-name';

const CLOSED_QUIPS = [
  "The espresso machine is in therapy. It's been through a lot.",
  'The barista is horizontal and unavailable for comment.',
  'Our beans are on strike. Their demands are unreasonable.',
  "Closed for emotional reasons. Mostly the barista's.",
  'We ran out of coffee. And patience. Mostly coffee.',
  "The milk frother became sentient. We're in negotiations.",
  'The barista went to find themselves. Found a nap instead.',
  'Even the portafilter needs a day off.',
];

const GAME_ROUNDS = 5;
const ROUND_MULT = (r) => 1 + (r - 1) * 0.25;
const MAX_TOTAL = Array.from({ length: GAME_ROUNDS }, (_, i) => 300 * ROUND_MULT(i + 1)).reduce((a, b) => a + b, 0);

const GAME_STAGES = [
  { id: 'grind', label: 'Grind the beans', hint: "Tap when the needle's in the zone." },
  { id: 'pull', label: 'Pull the shot', hint: 'Hold to pour. Let go at the line.' },
  { id: 'steam', label: 'Steam the milk', hint: 'Hold to heat. Let go at 150°. It coasts a little.' },
];

const STAGE_LINES = {
  grind: {
    perfect: ['Chef’s kiss. The beans thank you.', 'Uniform. Gorgeous. Suspiciously competent.'],
    good: ['Respectable grind. Your mother would be mildly proud.', 'Solid. Not inspiring, but solid.'],
    meh: ['Inconsistent grind. Like your sleep schedule.', 'Half dust, half gravel. A grind with commitment issues.'],
    bad: ['That’s not a grind, that’s gravel. Building a driveway?', 'You turned the beans into a fine powder of regret.', 'My blender has better instincts and it’s unplugged.'],
  },
  pull: {
    perfect: ['A shot so clean it should be illegal.', 'Right on the line. Who taught you that? Not us.'],
    good: ['Close enough. Nobody’s measuring. (I am.)', 'Decent pour. The crema is cautiously optimistic.'],
    meh: ['That’s a cup of wishful thinking.', 'You aimed for the line and hit the general neighborhood.'],
    bad: ['That’s a sip, not a shot. Are you rationing?', 'I’ve seen puddles with better extraction.', 'Did you pour that with your eyes closed? Be honest.'],
    fail: ['You overflowed it. The counter is now espresso. You owe me a towel.', 'Spilled. Congrats, you watered the floor.'],
  },
  steam: {
    perfect: ['Silky microfoam. I’m weeping a little.', 'Perfect temp. The milk feels seen.'],
    good: ['Warm and pleasant. Like a mediocre hug.', 'Good milk. Not great milk. Good milk.'],
    meh: ['Lukewarm. The milk is disappointed, not angry.', 'That temperature says “I gave up halfway.”'],
    bad: ['Cold milk. Did you steam it with a sigh?', 'That milk is somehow both burnt and sad.', 'You call that steamed? The milk is still asleep.'],
    fail: ['You boiled it. The milk has filed a formal complaint.', 'Scalded. That cow died for nothing.'],
  },
};

const VERDICTS = [
  { min: 0.85, title: ['Certified ', 'barista', '.'], line: 'Fine. You can have a job. It’s unpaid.' },
  { min: 0.65, title: ['Not ', 'terrible', '.'], line: 'You could work an airport coffee kiosk. At 4am. Alone.' },
  { min: 0.45, title: ['Aggressively ', 'mid', '.'], line: 'Gas-station coffee energy. Hot, technically.' },
  { min: 0.25, title: ['A crime against ', 'beans', '.'], line: 'Somewhere in Colombia, a farmer just felt a chill.' },
  { min: 0, title: ['Please ', 'stop', '.'], line: 'Never touch an espresso machine again. Or a kettle. Or water.' },
];

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const stageTier = (score) => (score >= 90 ? 'perfect' : score >= 70 ? 'good' : score >= 40 ? 'meh' : 'bad');

const COFFEE = '#4a2a17';
const CREMA = '#c98b4b';
const MILK_HOT = '#e0703a';

function ClosedView() {
  const [shopNote, setShopNote] = useState('');
  const [playing, setPlaying] = useState(false);
  const [quip] = useState(() => pick(CLOSED_QUIPS));

  useEffect(() => onSnapshot(
    SHOP_DOC,
    (snap) => setShopNote(snap.exists() ? (snap.data().note || '') : ''),
    (err) => console.error('shop listen failed', err)
  ), []);

  if (playing) return <BaristaGame onExit={() => setPlaying(false)} />;

  return (
    <div className="step-enter" style={{ padding: '32px 20px 48px', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
      <div style={{
        width: 72, height: 72, borderRadius: '50%',
        background: COLORS.ctaBg,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        marginBottom: 20,
        animation: 'float 3s ease-in-out infinite',
      }}>
        <DoorClosed size={30} color={COLORS.ctaText} />
      </div>
      <div style={sectionLabelStyle}>— We're closed</div>
      <h1 style={{ fontFamily: THEME.serifFont, fontSize: 38, fontWeight: 500, lineHeight: 1.05, letterSpacing: '-0.03em', margin: 0 }}>
        Sorry, we're <em style={{ fontStyle: 'italic', color: COLORS.copperDark }}>closed</em>.
      </h1>
      <p style={{ fontSize: 15, opacity: 0.75, marginTop: 12, maxWidth: 300, lineHeight: 1.45 }}>{quip}</p>

      {shopNote && (
        <div style={{
          marginTop: 20, padding: '12px 16px', borderRadius: 16, maxWidth: 320, width: '100%', boxSizing: 'border-box',
          background: COLORS.selectedBg, color: COLORS.selectedText, border: `1px solid ${COLORS.copper}40`,
        }}>
          <div style={{ fontFamily: THEME.monoFont, fontSize: 9, letterSpacing: '0.2em', textTransform: 'uppercase', opacity: 0.7, marginBottom: 4 }}>
            Note on the door
          </div>
          <div style={{ fontFamily: THEME.serifFont, fontSize: 16 }}>{shopNote}</div>
        </div>
      )}

      <div style={{ width: '100%', maxWidth: 360, marginTop: 36, textAlign: 'left' }}>
        <div style={sectionLabelStyle}>— While you wait</div>
        <div style={{ padding: 18, borderRadius: 16, background: COLORS.cream, border: `1px solid ${COLORS.espresso}10`, marginBottom: 28 }}>
          <div style={{ fontFamily: THEME.serifFont, fontSize: 24, fontWeight: 500, letterSpacing: '-0.03em', lineHeight: 1.1 }}>
            Make it <em style={{ fontStyle: 'italic', color: COLORS.copperDark }}>yourself</em> then.
          </div>
          <p style={{ fontSize: 13, opacity: 0.7, marginTop: 6, marginBottom: 14 }}>
            Five drinks. Grind, pull, steam. We'll be honest about how it went. Brutally.
          </p>
          <button
            onClick={() => setPlaying(true)}
            style={{
              width: '100%', padding: '14px 0', borderRadius: 16, border: 'none',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              fontSize: 15, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer',
              background: COLORS.ctaBg, color: COLORS.ctaText,
            }}
          >
            <Gamepad2 size={17} /> Play barista
          </button>
        </div>
        <Scoreboard />
      </div>
    </div>
  );
}

function BaristaGame({ onExit }) {
  const [round, setRound] = useState(1);
  const [stageIdx, setStageIdx] = useState(0);
  const [result, setResult] = useState(null);
  const [total, setTotal] = useState(0);
  const [over, setOver] = useState(false);
  const [gameId, setGameId] = useState(0);
  const resultRef = useRef(null);

  useEffect(() => {
    if (result) resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [result]);

  const stage = GAME_STAGES[stageIdx];

  const onStageDone = (score, fail) => {
    const s = Math.round(score);
    const lines = STAGE_LINES[stage.id];
    const line = fail && lines.fail ? pick(lines.fail) : pick(lines[stageTier(s)]);
    const points = Math.round(s * ROUND_MULT(round));
    setResult({ score: s, points, line, fail });
    setTotal((t) => t + points);
  };

  const next = () => {
    setResult(null);
    window.scrollTo({ top: 0 });
    if (stageIdx < GAME_STAGES.length - 1) setStageIdx(stageIdx + 1);
    else if (round < GAME_ROUNDS) { setRound(round + 1); setStageIdx(0); }
    else setOver(true);
  };

  const restart = () => {
    setRound(1); setStageIdx(0); setResult(null); setTotal(0); setOver(false); setGameId((g) => g + 1);
  };

  if (over) return <GameOver key={gameId} total={total} onAgain={restart} onExit={onExit} />;

  const StageComp = stage.id === 'grind' ? GrindStage : HoldStage;

  return (
    <div style={{ padding: '24px 20px 48px', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
        <div style={{ fontFamily: THEME.monoFont, fontSize: 11, letterSpacing: '0.2em', color: COLORS.copperDark, textTransform: 'uppercase' }}>
          Drink {round} / {GAME_ROUNDS}{round > 1 ? ` · ×${ROUND_MULT(round)}` : ''}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ fontFamily: THEME.serifFont, fontSize: 22, fontWeight: 600, letterSpacing: '-0.02em' }}>{total.toLocaleString()}</div>
          <button
            onClick={onExit}
            title="Quit"
            style={{ width: 32, height: 32, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: COLORS.cream, color: COLORS.espressoLight, border: `1px solid ${COLORS.espresso}15`, cursor: 'pointer' }}
          >
            <X size={14} />
          </button>
        </div>
      </div>

      <div key={`${gameId}-${round}-${stageIdx}`} className="step-enter">
        <div style={sectionLabelStyle}>— 0{stageIdx + 1} · {stage.label}</div>
        <p style={{ fontSize: 14, opacity: 0.7, marginTop: -4, marginBottom: 20 }}>{stage.hint}</p>
        <StageComp kind={stage.id} round={round} onDone={onStageDone} />
      </div>

      {result && (
        <div ref={resultRef} className="step-enter" style={{
          marginTop: 20, padding: 18, borderRadius: 16, scrollMarginBottom: 24,
          background: COLORS.selectedBg, color: COLORS.selectedText, border: `1px solid ${COLORS.copper}40`,
        }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ fontFamily: THEME.monoFont, fontSize: 10, letterSpacing: '0.2em', textTransform: 'uppercase', opacity: 0.7 }}>
              {result.fail ? 'Disaster' : stageTier(result.score) === 'perfect' ? 'Perfect' : `${result.score}% accurate`}
            </div>
            <div style={{ fontFamily: THEME.serifFont, fontSize: 26, fontWeight: 700, letterSpacing: '-0.03em' }}>+{result.points}</div>
          </div>
          <div style={{ fontFamily: THEME.serifFont, fontSize: 18, lineHeight: 1.3, marginTop: 8 }}>{result.line}</div>
          <button
            onClick={next}
            style={{
              marginTop: 14, width: '100%', padding: '12px 0', borderRadius: 14, border: 'none',
              fontSize: 14, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer',
              background: COLORS.copper, color: COLORS.ctaText,
            }}
          >
            {stageIdx === GAME_STAGES.length - 1 && round === GAME_ROUNDS ? 'See the damage' : 'Next →'}
          </button>
        </div>
      )}
    </div>
  );
}

// Needle sweeps back and forth; tap to stop it inside the zone.
function GrindStage({ round, onDone }) {
  const [pos, setPos] = useState(0);
  const [stopped, setStopped] = useState(false);
  const posRef = useRef(0);
  const zone = useMemo(() => {
    const w = Math.max(0.08, 0.22 - round * 0.025);
    const c = w / 2 + 0.05 + Math.random() * (0.9 - w);
    return { c, w };
  }, [round]);

  useEffect(() => {
    if (stopped) return;
    const speed = 0.8 + round * 0.3; // half-sweeps per second
    const offset = Math.random() * 2;
    const start = performance.now();
    let raf;
    const tick = (now) => {
      const t = ((now - start) / 1000) * speed + offset;
      const v = 1 - Math.abs((t % 2) - 1);
      posRef.current = v;
      setPos(v);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [stopped, round]);

  const stop = () => {
    if (stopped) return;
    setStopped(true);
    const dist = Math.abs(posRef.current - zone.c);
    onDone(100 * clamp01(1 - dist / (zone.w * 1.25)), false);
  };

  return (
    <div>
      <div style={{ position: 'relative', height: 64, borderRadius: 16, background: COLORS.cream, border: `1px solid ${COLORS.espresso}15`, overflow: 'hidden' }}>
        <div style={{
          position: 'absolute', top: 0, bottom: 0,
          left: `${(zone.c - zone.w / 2) * 100}%`, width: `${zone.w * 100}%`,
          background: `${COLORS.copper}55`, borderLeft: `2px solid ${COLORS.copper}`, borderRight: `2px solid ${COLORS.copper}`,
        }} />
        <div style={{
          position: 'absolute', top: 6, bottom: 6, width: 4, borderRadius: 2,
          left: `calc(${pos * 100}% - 2px)`,
          background: COLORS.espresso,
          boxShadow: `0 0 0 2px ${COLORS.paper}`,
        }} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: THEME.monoFont, fontSize: 9, letterSpacing: '0.2em', textTransform: 'uppercase', opacity: 0.6, marginTop: 6 }}>
        <span>Dust</span><span>Gravel</span>
      </div>
      <button
        onClick={stop}
        disabled={stopped}
        style={{
          marginTop: 20, width: '100%', padding: '22px 0', borderRadius: 18, border: 'none',
          fontSize: 17, fontWeight: 600, fontFamily: 'inherit', touchAction: 'manipulation',
          background: COLORS.ctaBg, color: COLORS.ctaText,
          opacity: stopped ? 0.4 : 1, cursor: stopped ? 'default' : 'pointer',
        }}
      >
        {stopped ? 'Ground.' : 'Grind!'}
      </button>
    </div>
  );
}

// Hold-to-fill mechanic shared by the shot pull and the milk steam.
function HoldStage({ kind, round, onDone }) {
  const isPull = kind === 'pull';
  const [value, setValue] = useState(isPull ? 0 : 70);
  const [holding, setHolding] = useState(false);
  const [done, setDone] = useState(false);
  const valueRef = useRef(isPull ? 0 : 70);
  const doneRef = useRef(false);
  const holdingRef = useRef(false);
  const heldFor = useRef(0);
  const target = useMemo(() => (isPull ? 0.55 + Math.random() * 0.3 : 150), [isPull, round]);

  const STEAM_MIN = 70;
  const STEAM_MAX = 200;
  const SCALD = 190;

  const rate = () => isPull
    ? 0.3 + round * 0.07
    : (20 + round * 4) * (1 + heldFor.current * 0.9);

  const finish = (fail) => {
    if (doneRef.current) return;
    doneRef.current = true;
    holdingRef.current = false;
    setDone(true);
    setHolding(false);
    let v = valueRef.current;
    if (!isPull && !fail) {
      v = v + rate() * 0.15; // carryover heat after you let go
      valueRef.current = v;
      setValue(v);
    }
    if (fail || (!isPull && v >= SCALD)) return onDone(0, true);
    const score = isPull
      ? 100 * clamp01(1 - Math.abs(v - target) / 0.15)
      : 100 * clamp01(1 - Math.abs(v - target) / 35);
    onDone(score, false);
  };

  useEffect(() => {
    if (!holding) return;
    let raf;
    let last = performance.now();
    const tick = (now) => {
      const dt = (now - last) / 1000;
      last = now;
      heldFor.current += dt;
      const v = valueRef.current + rate() * dt;
      valueRef.current = v;
      setValue(v);
      if (isPull ? v >= 1 : v >= SCALD) { finish(true); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [holding]);

  const press = (e) => {
    if (doneRef.current) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    holdingRef.current = true;
    setHolding(true);
  };
  const release = () => { if (holdingRef.current) finish(false); };

  return (
    <div>
      {isPull ? (
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <div style={{
            position: 'relative', width: 150, height: 170,
            borderRadius: '10px 10px 48px 48px',
            border: `4px solid ${COLORS.espresso}`, borderTop: 'none',
            background: COLORS.cream, overflow: 'hidden',
          }}>
            <div style={{
              position: 'absolute', left: 0, right: 0, bottom: 0,
              height: `${clamp01(value) * 100}%`,
              background: `linear-gradient(to top, ${COFFEE} 0%, ${COFFEE} 82%, ${CREMA} 100%)`,
            }} />
            <div style={{
              position: 'absolute', left: -4, right: -4, bottom: `${target * 100}%`,
              borderTop: `2px dashed ${COLORS.copper}`,
            }} />
            <div style={{
              position: 'absolute', right: 6, bottom: `calc(${target * 100}% + 4px)`,
              fontFamily: THEME.monoFont, fontSize: 9, letterSpacing: '0.15em', color: COLORS.copperDark, textTransform: 'uppercase',
            }}>Line</div>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 24 }}>
          <div style={{ position: 'relative', width: 40, height: 180, borderRadius: 20, background: COLORS.cream, border: `1px solid ${COLORS.espresso}20`, overflow: 'hidden' }}>
            <div style={{
              position: 'absolute', left: 0, right: 0,
              bottom: `${((140 - STEAM_MIN) / (STEAM_MAX - STEAM_MIN)) * 100}%`,
              height: `${(20 / (STEAM_MAX - STEAM_MIN)) * 100}%`,
              background: `${COLORS.copper}55`, borderTop: `2px solid ${COLORS.copper}`, borderBottom: `2px solid ${COLORS.copper}`,
            }} />
            <div style={{
              position: 'absolute', left: 10, right: 10, bottom: 4, borderRadius: 10,
              height: `calc(${clamp01((value - STEAM_MIN) / (STEAM_MAX - STEAM_MIN)) * 100}% - 4px)`,
              minHeight: 12,
              background: value >= SCALD ? COLORS.danger : MILK_HOT,
            }} />
          </div>
          <div>
            <div style={{ fontFamily: THEME.serifFont, fontSize: 56, fontWeight: 600, letterSpacing: '-0.04em', lineHeight: 1, color: value >= SCALD ? COLORS.danger : COLORS.espresso }}>
              {Math.round(value)}°
            </div>
            <div style={{ fontFamily: THEME.monoFont, fontSize: 10, letterSpacing: '0.2em', textTransform: 'uppercase', color: COLORS.copperDark, marginTop: 6 }}>
              Target 140–160°
            </div>
          </div>
        </div>
      )}
      <button
        onPointerDown={press}
        onPointerUp={release}
        onPointerCancel={release}
        onContextMenu={(e) => e.preventDefault()}
        disabled={done}
        style={{
          marginTop: 24, width: '100%', padding: '22px 0', borderRadius: 18, border: 'none',
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
          fontSize: 17, fontWeight: 600, fontFamily: 'inherit', touchAction: 'none',
          userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none',
          background: holding ? COLORS.copper : COLORS.ctaBg, color: COLORS.ctaText,
          opacity: done ? 0.4 : 1, cursor: done ? 'default' : 'pointer',
        }}
      >
        {isPull ? <Coffee size={18} /> : <Thermometer size={18} />}
        {done ? 'Done.' : holding ? (isPull ? 'Pouring…' : 'Steaming…') : 'Hold'}
      </button>
    </div>
  );
}

function GameOver({ total, onAgain, onExit }) {
  const [scores, setScores] = useState(null);
  const [name, setName] = useState(() => {
    try { return localStorage.getItem(PLAYER_NAME_KEY) || ''; } catch (e) { return ''; }
  });
  const [submitted, setSubmitted] = useState(null);
  const [busy, setBusy] = useState(false);
  const pct = total / MAX_TOTAL;
  const verdict = VERDICTS.find((v) => pct >= v.min);

  useEffect(() => onSnapshot(
    SCORES_DOC,
    (snap) => setScores(snap.exists() ? (snap.data().scores || []) : []),
    () => setScores([])
  ), []);

  const qualifies = scores !== null && (scores.length < MAX_SCORES || total > scores[scores.length - 1].score);

  const submit = async () => {
    const n = name.trim().slice(0, 16);
    if (!n || busy) return;
    setBusy(true);
    const entry = { name: n, score: total, at: Date.now() };
    try {
      localStorage.setItem(PLAYER_NAME_KEY, n);
    } catch (e) {}
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(SCORES_DOC);
        const list = snap.exists() ? (snap.data().scores || []) : [];
        const next = [...list, entry].sort((a, b) => b.score - a.score || a.at - b.at).slice(0, MAX_SCORES);
        tx.set(SCORES_DOC, { scores: next }, { merge: true });
      });
      setSubmitted(entry);
    } catch (e) {
      console.error('score save failed', e);
      alert('Could not save your score.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="step-enter" style={{ padding: '32px 20px 48px' }}>
      <div style={{ textAlign: 'center' }}>
        <div style={sectionLabelStyle}>— Final score</div>
        <div style={{ fontFamily: THEME.serifFont, fontSize: 64, fontWeight: 700, letterSpacing: '-0.04em', lineHeight: 1, animation: 'popIn 0.6s cubic-bezier(0.34, 1.56, 0.64, 1) both' }}>
          {total.toLocaleString()}
        </div>
        <div style={{ fontFamily: THEME.monoFont, fontSize: 10, letterSpacing: '0.2em', opacity: 0.6, marginTop: 6 }}>
          OUT OF {MAX_TOTAL.toLocaleString()}
        </div>
        <h1 style={{ fontFamily: THEME.serifFont, fontSize: 32, fontWeight: 500, letterSpacing: '-0.03em', lineHeight: 1.05, margin: '24px 0 0' }}>
          {verdict.title[0]}<em style={{ fontStyle: 'italic', color: COLORS.copperDark }}>{verdict.title[1]}</em>{verdict.title[2]}
        </h1>
        <p style={{ fontSize: 15, opacity: 0.75, marginTop: 10, lineHeight: 1.45 }}>{verdict.line}</p>
      </div>

      <div style={{ maxWidth: 360, margin: '28px auto 0' }}>
        {scores !== null && !submitted && (
          qualifies ? (
            <div style={{ padding: 16, borderRadius: 16, background: COLORS.cream, border: `1px solid ${COLORS.espresso}10`, marginBottom: 20 }}>
              <div style={{ ...sectionLabelStyle, marginBottom: 10 }}>You made the board. Somehow.</div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  value={name}
                  maxLength={16}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') submit(); }}
                  placeholder="Your name"
                  style={{ flex: 1, minWidth: 0, padding: '10px 12px', borderRadius: 12, fontSize: 15, outline: 'none', background: COLORS.paper, color: COLORS.espresso, border: `1px solid ${COLORS.espresso}20`, fontFamily: THEME.sansFont }}
                />
                <button
                  onClick={submit}
                  disabled={!name.trim() || busy}
                  style={{ padding: '0 16px', borderRadius: 12, border: 'none', fontSize: 14, fontWeight: 600, fontFamily: 'inherit', background: COLORS.ctaBg, color: COLORS.ctaText, opacity: !name.trim() || busy ? 0.4 : 1, cursor: 'pointer' }}
                >
                  {busy ? '…' : 'Save'}
                </button>
              </div>
            </div>
          ) : (
            <div style={{ padding: 14, borderRadius: 16, background: COLORS.cream, fontSize: 13, opacity: 0.8, textAlign: 'center', marginBottom: 20 }}>
              Didn't make the top {MAX_SCORES}. The scoreboard has standards.
            </div>
          )
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 28 }}>
          <button
            onClick={onAgain}
            style={{ padding: '14px 0', borderRadius: 16, border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontSize: 14, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer', background: COLORS.ctaBg, color: COLORS.ctaText }}
          >
            <RotateCcw size={15} /> Try again
          </button>
          <button
            onClick={onExit}
            style={{ padding: '14px 0', borderRadius: 16, fontSize: 14, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer', background: 'transparent', color: COLORS.espresso, border: `1px solid ${COLORS.espresso}30` }}
          >
            I give up
          </button>
        </div>

        <Scoreboard scores={scores} highlight={submitted} />
      </div>
    </div>
  );
}

function Scoreboard({ scores: scoresProp, highlight }) {
  const [own, setOwn] = useState(null);
  const controlled = scoresProp !== undefined;

  useEffect(() => {
    if (controlled) return;
    return onSnapshot(
      SCORES_DOC,
      (snap) => setOwn(snap.exists() ? (snap.data().scores || []) : []),
      () => setOwn([])
    );
  }, [controlled]);

  const scores = controlled ? scoresProp : own;

  return (
    <div>
      <div style={{ ...sectionLabelStyle, display: 'flex', alignItems: 'center', gap: 6 }}>
        <Trophy size={12} /> High scores
      </div>
      {scores === null ? (
        <div style={{ fontFamily: THEME.monoFont, fontSize: 11, letterSpacing: '0.2em', opacity: 0.6, padding: '16px 0' }}>{THEME.brewingLabel}</div>
      ) : scores.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '28px 16px', borderRadius: 16, fontSize: 14, opacity: 0.6, background: COLORS.cream, fontStyle: 'italic' }}>
          No scores yet. Be the first disappointment.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {scores.map((s, i) => {
            const mine = highlight && s.at === highlight.at && s.name === highlight.name;
            return (
              <div
                key={`${s.at}-${i}`}
                className={mine ? 'new-order' : undefined}
                style={{
                  padding: '10px 14px', borderRadius: 14, display: 'flex', alignItems: 'center', gap: 12,
                  background: mine ? COLORS.selectedBg : COLORS.cream,
                  color: mine ? COLORS.selectedText : COLORS.espresso,
                  border: `1px solid ${mine ? COLORS.copper + '40' : COLORS.espresso + '10'}`,
                }}
              >
                <div style={{ width: 22, fontFamily: THEME.monoFont, fontSize: 12, opacity: 0.7, display: 'flex', justifyContent: 'center' }}>
                  {i === 0 ? <Crown size={15} color={COLORS.copper} /> : i + 1}
                </div>
                <div style={{ flex: 1, minWidth: 0, fontFamily: THEME.serifFont, fontSize: 16, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {s.name}
                </div>
                <div style={{ fontFamily: THEME.monoFont, fontSize: 13, fontWeight: 500 }}>{s.score.toLocaleString()}</div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Admin: open/close the shop and leave a note on the door.
function ShopToggle() {
  const [shop, setShop] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const noteLoaded = useRef(false);

  useEffect(() => onSnapshot(
    SHOP_DOC,
    (snap) => {
      const d = snap.exists() ? snap.data() : {};
      setShop({ closed: !!d.closed, note: d.note || '' });
      if (!noteLoaded.current) { noteLoaded.current = true; setNote(d.note || ''); }
    },
    (err) => { console.error('shop listen failed', err); setShop({ closed: false, note: '' }); }
  ), []);

  const toggle = async () => {
    if (!shop) return;
    setBusy(true);
    try {
      await setDoc(SHOP_DOC, { closed: !shop.closed, updatedAt: serverTimestamp() }, { merge: true });
    } catch (e) {
      console.error('shop toggle failed', e);
      alert('Could not update. Check your Firebase setup.');
    } finally {
      setBusy(false);
    }
  };

  const saveNote = () => {
    if (!shop || note.trim() === shop.note) return;
    setDoc(SHOP_DOC, { note: note.trim() }, { merge: true }).catch(console.error);
  };

  const closed = !!shop?.closed;

  return (
    <div style={{
      padding: 14, borderRadius: 16, marginBottom: 16,
      background: closed ? COLORS.selectedBg : COLORS.cream,
      color: closed ? COLORS.selectedText : COLORS.espresso,
      border: `1px solid ${closed ? COLORS.copper : COLORS.espresso + '10'}`,
      transition: 'all 0.2s',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 }}>
          <div style={{
            width: 36, height: 36, borderRadius: '50%', flexShrink: 0,
            background: closed ? COLORS.copper : COLORS.paper,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            {closed ? <DoorClosed size={16} color={COLORS.ctaText} /> : <DoorOpen size={16} color={COLORS.espressoLight} />}
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontFamily: THEME.serifFont, fontSize: 15, fontWeight: 500 }}>
              {shop === null ? 'Shop status' : closed ? 'Closed' : 'Open for orders'}
            </div>
            <div style={{ fontSize: 12, opacity: 0.75, marginTop: 2 }}>
              {closed ? 'Customers get the closed sign + the game' : 'Customers can place orders'}
            </div>
          </div>
        </div>
        <button
          onClick={toggle}
          disabled={busy || shop === null}
          style={{
            padding: '8px 14px', borderRadius: 999, fontSize: 12, fontWeight: 600, border: 'none', flexShrink: 0,
            background: closed ? COLORS.cream : COLORS.ctaBg,
            color: closed ? COLORS.espresso : COLORS.ctaText,
            cursor: busy ? 'wait' : 'pointer', opacity: busy || shop === null ? 0.5 : 1, fontFamily: 'inherit',
          }}
        >
          {busy ? '...' : closed ? 'Open up' : 'Close shop'}
        </button>
      </div>
      {closed && (
        <input
          value={note}
          maxLength={80}
          onChange={(e) => setNote(e.target.value)}
          onBlur={saveNote}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
          placeholder="Note on the door (optional) — e.g. Back at 3"
          style={{
            marginTop: 12, width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 12, fontSize: 13, outline: 'none',
            background: COLORS.paper, color: COLORS.espresso, border: `1px solid ${COLORS.espresso}20`, fontFamily: THEME.sansFont,
          }}
        />
      )}
    </div>
  );
}

function AdminView({ addons, saveMenu }) {
  const [authed, setAuthed] = useState(() => {
    try {
      return localStorage.getItem(ADMIN_AUTH_KEY) === ADMIN_PASSWORD;
    } catch (e) {
      return false;
    }
  });

  if (!authed) {
    return <PasswordGate onSuccess={() => setAuthed(true)} />;
  }

  return <AdminPanel addons={addons} saveMenu={saveMenu} onSignOut={() => {
    try { localStorage.removeItem(ADMIN_AUTH_KEY); } catch (e) {}
    setAuthed(false);
  }} />;
}

function PasswordGate({ onSuccess }) {
  const [pw, setPw] = useState('');
  const [error, setError] = useState(false);

  const submit = () => {
    if (pw === ADMIN_PASSWORD) {
      try { localStorage.setItem(ADMIN_AUTH_KEY, ADMIN_PASSWORD); } catch (e) {}
      setError(false);
      onSuccess();
    } else {
      setError(true);
      setPw('');
    }
  };

  return (
    <div style={{ padding: '64px 24px 48px', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
      <div style={{
        width: 64, height: 64, borderRadius: '50%',
        background: COLORS.ctaBg,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        marginBottom: 20,
      }}>
        <Lock size={26} color={COLORS.ctaText} />
      </div>
      <div style={{ fontFamily: THEME.monoFont, fontSize: 10, letterSpacing: '0.25em', color: COLORS.copperDark, textTransform: 'uppercase', marginBottom: 8 }}>
        — Owner only
      </div>
      <h1 style={{ fontFamily: THEME.serifFont, fontSize: 30, fontWeight: 500, lineHeight: 1, letterSpacing: '-0.03em', margin: 0 }}>
        Enter <em style={{ fontStyle: 'italic', color: COLORS.copperDark }}>password</em>.
      </h1>
      <p style={{ fontSize: 13, opacity: 0.7, marginTop: 10, marginBottom: 28, maxWidth: 280 }}>
        The menu and order alerts are restricted to the owner.
      </p>

      <input
        type="password"
        autoFocus
        value={pw}
        onChange={(e) => { setPw(e.target.value); setError(false); }}
        onKeyDown={(e) => { if (e.key === 'Enter') submit(); }}
        placeholder="Password"
        style={{
          width: '100%',
          maxWidth: 280,
          padding: '14px 16px',
          borderRadius: 14,
          fontSize: 15,
          textAlign: 'center',
          outline: 'none',
          background: COLORS.cream,
          border: `1px solid ${error ? '#c25555' : COLORS.espresso + '20'}`,
          fontFamily: THEME.sansFont,
          letterSpacing: pw ? '0.3em' : 'normal',
        }}
      />
      {error && (
        <div style={{ marginTop: 10, fontSize: 12, color: '#c25555' }}>
          That's not the password.
        </div>
      )}
      <button
        onClick={submit}
        disabled={!pw}
        style={{
          marginTop: 16,
          width: '100%',
          maxWidth: 280,
          padding: '12px 0',
          borderRadius: 14,
          fontSize: 14,
          fontWeight: 600,
          background: COLORS.ctaBg,
          color: COLORS.ctaText,
          border: 'none',
          cursor: pw ? 'pointer' : 'not-allowed',
          opacity: pw ? 1 : 0.4,
          fontFamily: 'inherit',
        }}
      >
        Unlock
      </button>
    </div>
  );
}

function AdminPanel({ addons, saveMenu, onSignOut }) {
  const [activeCat, setActiveCat] = useState('syrups');
  const [newName, setNewName] = useState('');

  const addItem = () => {
    const name = newName.trim();
    if (!name) return;
    const next = {
      ...addons,
      [activeCat]: [...(addons[activeCat] || []), { id: `${activeCat}${Date.now()}`, name }],
    };
    saveMenu(next);
    setNewName('');
  };

  const removeItem = (id) => {
    saveMenu({ ...addons, [activeCat]: addons[activeCat].filter((x) => x.id !== id) });
  };

  const placeholderName = { syrups: 'Cardamom', spices: 'Nutmeg', extras: 'Honey' }[activeCat];

  return (
    <div style={{ padding: '24px 20px 48px' }}>
      <div style={{ marginBottom: 24, display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={sectionLabelStyle}>{THEME.ownerHeroPre}</div>
          <h1 style={{ fontFamily: THEME.serifFont, fontSize: 34, fontWeight: 500, lineHeight: 1, letterSpacing: '-0.03em', margin: 0 }}>
            {THEME.ownerHeroLine[0]}<em style={{ fontStyle: 'italic', color: COLORS.copperDark }}>{THEME.ownerHeroLine[1]}</em>{THEME.ownerHeroLine[2]}
          </h1>
          <p style={{ fontSize: 14, opacity: 0.7, marginTop: 8 }}>Changes save instantly and appear for everyone.</p>
        </div>
        <button
          onClick={onSignOut}
          title="Sign out"
          style={{
            width: 36, height: 36, borderRadius: '50%',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: COLORS.cream,
            color: COLORS.espressoLight,
            border: `1px solid ${COLORS.espresso}15`,
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          <LogOut size={15} />
        </button>
      </div>

      <ShopToggle />
      <NotifToggle />
      <TotalStat />
      <OpenOrders />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4, marginBottom: 20, padding: 4, borderRadius: 16, background: COLORS.cream }}>
        {Object.keys(CATEGORY_LABELS).map((cat) => (
          <button
            key={cat}
            onClick={() => setActiveCat(cat)}
            style={{
              padding: '8px 4px',
              borderRadius: 12,
              fontSize: 11,
              fontWeight: 500,
              background: activeCat === cat ? COLORS.selectedBg : 'transparent',
              color: activeCat === cat ? COLORS.selectedText : COLORS.espresso,
              border: 'none',
              cursor: 'pointer',
              fontFamily: 'inherit',
            }}
          >
            {CATEGORY_LABELS[cat]}
          </button>
        ))}
      </div>

      <div style={{ padding: 16, borderRadius: 16, marginBottom: 20, background: COLORS.cream, border: `1px solid ${COLORS.espresso}10` }}>
        <div style={{ ...sectionLabelStyle, marginBottom: 10 }}>Add new</div>
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') addItem(); }}
          placeholder={`Name (e.g. ${placeholderName})`}
          style={{ width: '100%', padding: '10px 12px', borderRadius: 12, fontSize: 14, outline: 'none', minWidth: 0, background: COLORS.paper, border: `1px solid ${COLORS.espresso}20`, fontFamily: THEME.sansFont, marginBottom: 8, boxSizing: 'border-box' }}
        />
        <button
          onClick={addItem}
          disabled={!newName.trim()}
          style={{
            width: '100%',
            padding: '10px 0',
            borderRadius: 12,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            fontSize: 14,
            fontWeight: 600,
            background: COLORS.ctaBg,
            color: COLORS.ctaText,
            opacity: !newName.trim() ? 0.4 : 1,
            border: 'none',
            cursor: 'pointer',
            fontFamily: 'inherit',
          }}
        >
          <Plus size={15} /> Add to {CATEGORY_LABELS[activeCat]}
        </button>
      </div>

      <SectionLabel>Current items · {addons[activeCat]?.length || 0}</SectionLabel>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {!addons[activeCat]?.length ? (
          <div style={{ textAlign: 'center', padding: '40px 0', borderRadius: 16, fontSize: 14, opacity: 0.6, background: COLORS.cream, fontStyle: 'italic' }}>
            No items yet. Add one above.
          </div>
        ) : (
          addons[activeCat].map((item) => (
            <div key={item.id} style={{ padding: '12px 16px', borderRadius: 16, display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: COLORS.cream, border: `1px solid ${COLORS.espresso}10` }}>
              <div style={{ fontFamily: THEME.serifFont, fontSize: 16, fontWeight: 500 }}>{item.name}</div>
              <button
                onClick={() => removeItem(item.id)}
                style={{ width: 36, height: 36, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: COLORS.paper, color: COLORS.espressoLight, border: 'none', cursor: 'pointer' }}
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
