import { useCallback, useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard,
  LogOut,
  ShieldCheck,
  ShoppingBag,
  User,
  UserPlus,
  X,
  KeyRound,
} from 'lucide-react';
import { AdminDashboard } from './components/AdminDashboard';
import { AuthModal } from './components/AuthModal';
import { CartDrawer } from './components/CartDrawer';
import { CatalogOverlay } from './components/CatalogOverlay';
import { CheckoutModal, OrderSuccessModal } from './components/CheckoutModal';
import { CustomerDashboard } from './components/CustomerDashboard';
import { LoadingScreen } from './components/LoadingScreen';
import { SoundWaveIcon } from './components/SoundWaveIcon';
import {
  LABELS,
  LabelId,
  MENU_LINKS,
  SECTIONS,
  SPECS_ROWS,
} from './engine/config';
import { RoomMode } from './engine/audio';
import { clamp, easeSettle, easeTextReveal } from './engine/math';
import { AuvaneSceneController, FrameSnapshot } from './engine/sceneController';
import { auvaneApi } from './lib/api';
import type {
  ActiveOverlay,
  AuthTab,
  CartItem,
  DashboardTab,
  OrderRecord,
  ProductRecord,
  PublicUser,
} from './types/shop';

const ASK_QUESTIONS: ReadonlyArray<{ q: string; a: string }> = [
  {
    q: 'Will people notice them?',
    a: 'Very little. The ceramic body sits behind the ear and the slim wire takes on the colour of your skin.',
  },
  {
    q: 'How long does a charge last?',
    a: 'About 26 hours. The case holds four more full charges, so a week away needs no cable.',
  },
  {
    q: 'Can I take calls with them?',
    a: 'Yes. Tap the lower touch point once and calls and music go straight to both ears.',
  },
];

interface LabelAnimState {
  t: number;
  active: boolean;
  elapsed: number;
}

export default function App() {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<AuvaneSceneController | null>(null);

  // Original 3D page states
  const [ready, setReady] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [panel, setPanel] = useState<'none' | 'specs' | 'ask'>('none');
  const [soundOn, setSoundOn] = useState(false);
  const [volumeStep, setVolumeStep] = useState(3);
  const [roomMode, setRoomMode] = useState<RoomMode>('room');
  const [phoneLinked, setPhoneLinked] = useState(false);
  const [hoveredTouch, setHoveredTouch] = useState<'volume' | 'mode' | 'link' | null>(null);
  const [rippleTouch, setRippleTouch] = useState<'volume' | 'mode' | 'link' | null>(null);
  const [selectedQuestion, setSelectedQuestion] = useState<number | null>(null);
  const [typedAnswer, setTypedAnswer] = useState('Pick a question to begin.');
  const [startAgainShown, setStartAgainShown] = useState(false);

  // E-Commerce & Auth states
  const [user, setUser] = useState<PublicUser | null>(null);
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [overlay, setOverlay] = useState<ActiveOverlay>('none');
  const [authTab, setAuthTab] = useState<AuthTab>('signin');
  const [dashboardTab, setDashboardTab] = useState<DashboardTab>('orders');
  const [checkoutItems, setCheckoutItems] = useState<CartItem[]>([]);
  const [pendingCheckoutItems, setPendingCheckoutItems] = useState<CartItem[] | null>(null);
  const [lastOrder, setLastOrder] = useState<OrderRecord | null>(null);

  // Refs for focus & click-outside
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);
  const specsBtnRef = useRef<HTMLButtonElement | null>(null);
  const askBtnRef = useRef<HTMLButtonElement | null>(null);
  const specsPanelRef = useRef<HTMLDivElement | null>(null);
  const askPanelRef = useRef<HTMLDivElement | null>(null);
  const menuShellRef = useRef<HTMLDivElement | null>(null);
  const accountWrapRef = useRef<HTMLDivElement | null>(null);
  const lastPanelOpenerRef = useRef<HTMLButtonElement | null>(null);

  // Per-frame DOM refs
  const headlineRefs = useRef<(HTMLHeadingElement | null)[]>([]);
  const copyRefs = useRef<(HTMLParagraphElement | null)[]>([]);
  const labelItemRefs = useRef<Record<LabelId, HTMLDivElement | null>>({
    pearl: null,
    wire: null,
    volume: null,
    mode: null,
    link: null,
    core: null,
    chip: null,
  });
  const leaderPathRefs = useRef<Record<LabelId, SVGPathElement | null>>({
    pearl: null,
    wire: null,
    volume: null,
    mode: null,
    link: null,
    core: null,
    chip: null,
  });
  const leaderDotRefs = useRef<Record<LabelId, SVGCircleElement | null>>({
    pearl: null,
    wire: null,
    volume: null,
    mode: null,
    link: null,
    core: null,
    chip: null,
  });
  const hotspotRefs = useRef<Record<'volume' | 'mode' | 'link', HTMLButtonElement | null>>({
    volume: null,
    mode: null,
    link: null,
  });
  const thumbRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const soundHintRef = useRef<HTMLDivElement | null>(null);

  const textKRef = useRef({
    headline: [0, 0, 0, 0],
    copy: [0, 0, 0, 0],
    lastTime: 0,
    bootedApplied: false,
    startAgainRef: false,
  });
  const labelAnimRef = useRef<Record<LabelId, LabelAnimState>>({
    pearl: { t: 0, active: false, elapsed: 10 },
    wire: { t: 0, active: false, elapsed: 10 },
    volume: { t: 0, active: false, elapsed: 10 },
    mode: { t: 0, active: false, elapsed: 10 },
    link: { t: 0, active: false, elapsed: 10 },
    core: { t: 0, active: false, elapsed: 10 },
    chip: { t: 0, active: false, elapsed: 10 },
  });
  const pointerPosRef = useRef({ x: -200, y: -200 });
  const isDraggingScrollRef = useRef(false);
  const reducedMotionRef = useRef(false);

  // Load products & existing session on mount
  const loadProducts = useCallback(async () => {
    try {
      const list = await auvaneApi.getProducts();
      setProducts(list);
    } catch {
      // keep existing list
    }
  }, []);

  useEffect(() => {
    void loadProducts();
    auvaneApi
      .getMe()
      .then((u) => setUser(u))
      .catch(() => setUser(null));
  }, [loadProducts]);

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  const getLabelText = useCallback(
    (id: LabelId): string => {
      if (id === 'volume') return volumeStep === 3 ? 'VOLUME' : `VOLUME ${volumeStep}/5`;
      if (id === 'mode') {
        if (roomMode === 'cafe') return 'MODE: CAFE';
        if (roomMode === 'music') return 'MODE: MUSIC';
        return 'ROOM MODE';
      }
      if (id === 'link') return phoneLinked ? 'PHONE LINKED' : 'PHONE LINK';
      const spec = LABELS.find((l) => l.id === id);
      return spec ? spec.defaultText : '';
    },
    [volumeStep, roomMode, phoneLinked],
  );

  // Lock 3D scroll/keyboard while any modal, drawer, menu or panel is open
  const anyUiOpen =
    menuOpen || panel !== 'none' || cartOpen || overlay !== 'none';

  useEffect(() => {
    controllerRef.current?.setUiBlocked(anyUiOpen);
  }, [anyUiOpen]);

  // Close menus/panels on Escape and click outside
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (accountMenuOpen) {
        setAccountMenuOpen(false);
      } else if (cartOpen) {
        setCartOpen(false);
      } else if (overlay !== 'none') {
        setOverlay('none');
      } else if (panel !== 'none') {
        setPanel('none');
        lastPanelOpenerRef.current?.focus();
      } else if (menuOpen) {
        setMenuOpen(false);
        menuBtnRef.current?.focus();
      }
    };
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        panel === 'specs' &&
        specsPanelRef.current &&
        !specsPanelRef.current.contains(target) &&
        !specsBtnRef.current?.contains(target)
      ) {
        setPanel('none');
      } else if (
        panel === 'ask' &&
        askPanelRef.current &&
        !askPanelRef.current.contains(target) &&
        !askBtnRef.current?.contains(target)
      ) {
        setPanel('none');
      }
      if (
        menuOpen &&
        menuShellRef.current &&
        !menuShellRef.current.contains(target)
      ) {
        setMenuOpen(false);
      }
      if (
        accountMenuOpen &&
        accountWrapRef.current &&
        !accountWrapRef.current.contains(target)
      ) {
        setAccountMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
    };
  }, [panel, menuOpen, accountMenuOpen, cartOpen, overlay]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      pointerPosRef.current.x = e.clientX;
      pointerPosRef.current.y = e.clientY;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  // Ask panel typewriter (2 letters every 22ms)
  useEffect(() => {
    if (selectedQuestion === null) {
      setTypedAnswer('Pick a question to begin.');
      return;
    }
    const full = ASK_QUESTIONS[selectedQuestion].a;
    if (reducedMotionRef.current) {
      setTypedAnswer(full);
      return;
    }
    setTypedAnswer('');
    let i = 0;
    const id = window.setInterval(() => {
      i += 2;
      if (i >= full.length) {
        setTypedAnswer(full);
        window.clearInterval(id);
      } else {
        setTypedAnswer(full.slice(0, i));
      }
    }, 22);
    return () => window.clearInterval(id);
  }, [selectedQuestion]);

  // 3D frame updater
  const handleFrame = useCallback((snap: FrameSnapshot) => {
    const stage = stageRef.current;
    if (stage && snap.booted && !textKRef.current.bootedApplied) {
      textKRef.current.bootedApplied = true;
      stage.classList.add('is-booted');
    }

    const now = performance.now();
    const dt =
      textKRef.current.lastTime > 0
        ? Math.min(0.06, Math.max(0.001, (now - textKRef.current.lastTime) / 1000))
        : 0.016;
    textKRef.current.lastTime = now;
    const reduced = reducedMotionRef.current;
    const p = snap.p;

    const section1Ready =
      reduced ||
      (snap.restartActive ? snap.restartTime >= 2.35 : snap.bootTime >= 1.05);

    SECTIONS.forEach((sec, idx) => {
      const hInRange =
        idx === 0
          ? section1Ready && p <= sec.headlineRange[1]
          : !snap.restartActive &&
            p >= sec.headlineRange[0] &&
            p <= sec.headlineRange[1];
      const cInRange =
        idx === 0
          ? section1Ready && p <= sec.copyRange[1]
          : !snap.restartActive &&
            p >= sec.copyRange[0] &&
            p <= sec.copyRange[1];

      const prevH = textKRef.current.headline[idx];
      const nextH = reduced
        ? hInRange
          ? 1
          : 0
        : hInRange
          ? clamp(prevH + sec.enterRate * dt, 0, 1)
          : clamp(prevH - 2.6 * dt, 0, 1);
      textKRef.current.headline[idx] = nextH;

      const hEl = headlineRefs.current[idx];
      if (hEl) {
        if (nextH <= 0.001) {
          hEl.style.opacity = '0';
          hEl.style.visibility = 'hidden';
        } else {
          hEl.style.visibility = 'visible';
          if (hInRange || reduced) {
            const ek = easeTextReveal(nextH);
            const mask = `linear-gradient(97deg, #000 ${(ek * 140 - 40).toFixed(1)}%, transparent ${(ek * 140).toFixed(1)}%)`;
            hEl.style.opacity = '1';
            hEl.style.maskImage = mask;
            hEl.style.webkitMaskImage = mask;
          } else {
            hEl.style.maskImage = 'none';
            hEl.style.webkitMaskImage = 'none';
            hEl.style.opacity = nextH.toFixed(3);
          }
        }
      }

      const prevC = textKRef.current.copy[idx];
      const nextC = reduced
        ? cInRange
          ? 1
          : 0
        : cInRange
          ? clamp(prevC + sec.enterRate * dt, 0, 1)
          : clamp(prevC - 2.6 * dt, 0, 1);
      textKRef.current.copy[idx] = nextC;

      const cEl = copyRefs.current[idx];
      if (cEl) {
        if (nextC <= 0.001) {
          cEl.style.opacity = '0';
          cEl.style.visibility = 'hidden';
        } else {
          cEl.style.visibility = 'visible';
          const ek = easeTextReveal(nextC);
          const mask = `linear-gradient(97deg, #000 ${(ek * 140 - 40).toFixed(1)}%, transparent ${(ek * 140).toFixed(1)}%)`;
          cEl.style.opacity = '1';
          cEl.style.maskImage = mask;
          cEl.style.webkitMaskImage = mask;
        }
      }
    });

    const mobile = snap.isMobilePortrait;
    const u = snap.unitPx;
    const vw = snap.viewportW;
    const vh = snap.viewportH;

    for (const spec of LABELS) {
      const active =
        !snap.restartActive && p >= spec.range[0] && p <= spec.range[1];
      const st = labelAnimRef.current[spec.id];
      if (active !== st.active) {
        st.active = active;
        st.elapsed = 0;
      } else {
        st.elapsed += dt;
      }

      const itemEl = labelItemRefs.current[spec.id];
      const pathEl = leaderPathRefs.current[spec.id];
      const dotEl = leaderDotRefs.current[spec.id];
      const anchor = snap.anchors[spec.id];

      let lineDraw = 0;
      let textOp = 0;
      let dotOp = 0;
      let hotScale = 0.4;

      if (reduced) {
        lineDraw = active ? 1 : 0;
        textOp = active ? 1 : 0;
        dotOp = active ? 1 : 0;
        hotScale = active ? 1 : 0.4;
      } else if (active) {
        lineDraw = easeSettle(clamp(st.elapsed / 0.8, 0, 1));
        textOp = clamp((st.elapsed - 0.3) / 0.5, 0, 1);
        dotOp = clamp((st.elapsed - 0.45) / 0.4, 0, 1);
        hotScale = 0.4 + 0.6 * easeSettle(clamp(st.elapsed / 0.5, 0, 1));
      } else {
        lineDraw = 1 - clamp(st.elapsed / 0.4, 0, 1);
        textOp = 1 - clamp(st.elapsed / 0.35, 0, 1);
        dotOp = 1 - clamp(st.elapsed / 0.25, 0, 1);
        hotScale = 0.4;
      }

      const posCfg = mobile ? spec.mobile : spec.desktop;
      let tx = snap.centerX + posCfg.x * u;
      let ty = snap.centerY + posCfg.y * u;
      const estW = Math.max(88, spec.defaultText.length * 10 * Math.max(0.85, u));
      tx = posCfg.side === 'right' ? clamp(tx, 16 + estW, vw - 16) : clamp(tx, 16, vw - 16 - estW);
      ty = clamp(ty, 74, vh - 80);

      if (itemEl) {
        const alignShift = posCfg.side === 'right' ? '-100%' : '0%';
        itemEl.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) translate(${alignShift}, -50%)`;
        itemEl.style.opacity = textOp.toFixed(3);
        itemEl.style.visibility = textOp > 0.01 ? 'visible' : 'hidden';
      }

      if (pathEl && dotEl && anchor.visible && (lineDraw > 0.005 || dotOp > 0.005)) {
        const startX = posCfg.side === 'right' ? tx + 10 : tx - 10;
        const startY = ty;
        const endX = anchor.x;
        const endY = anchor.y;
        const bendDir = endX - startX >= 0 ? 1 : -1;
        let elbowX = endX - bendDir * Math.abs(endY - startY);
        if (posCfg.side === 'right' && elbowX < startX + 12) elbowX = startX + 12;
        else if (posCfg.side === 'left' && elbowX > startX - 12) elbowX = startX - 12;

        pathEl.setAttribute(
          'd',
          `M ${startX.toFixed(1)} ${startY.toFixed(1)} L ${elbowX.toFixed(1)} ${startY.toFixed(1)} L ${endX.toFixed(1)} ${endY.toFixed(1)}`,
        );
        const len = Math.abs(elbowX - startX) + Math.hypot(endX - elbowX, endY - startY);
        pathEl.style.strokeDasharray = `${len.toFixed(1)}`;
        pathEl.style.strokeDashoffset = `${((1 - lineDraw) * len).toFixed(1)}`;
        pathEl.style.opacity = lineDraw > 0.01 ? '0.62' : '0';
        dotEl.setAttribute('cx', endX.toFixed(1));
        dotEl.setAttribute('cy', endY.toFixed(1));
        dotEl.style.opacity = dotOp.toFixed(3);
      } else {
        if (pathEl) pathEl.style.opacity = '0';
        if (dotEl) dotEl.style.opacity = '0';
      }

      if (spec.interactive) {
        const hs = hotspotRefs.current[spec.interactive];
        if (hs) {
          const isHov = hs.matches(':hover') || hs.dataset.hov === '1';
          hs.style.transform = `translate3d(${anchor.x.toFixed(1)}px, ${anchor.y.toFixed(1)}px, 0) scale(${(hotScale * (isHov ? 1.16 : 1)).toFixed(3)})`;
          hs.style.opacity = active && anchor.visible ? textOp.toFixed(3) : '0';
          hs.style.pointerEvents = active && textOp > 0.25 ? 'auto' : 'none';
          hs.tabIndex = active ? 0 : -1;
        }
      }
    }

    if (thumbRef.current) {
      thumbRef.current.style.transform = `translate3d(0, ${(snap.scrollFraction * Math.max(0, vh - 64)).toFixed(1)}px, 0)`;
    }

    if (soundHintRef.current) {
      const show =
        snap.soundHintVisible &&
        !mobile &&
        pointerPosRef.current.x > 0 &&
        pointerPosRef.current.y > 0;
      soundHintRef.current.style.opacity = show ? '0.78' : '0';
      soundHintRef.current.style.transform = `translate3d(${(pointerPosRef.current.x + 16).toFixed(1)}px, ${(pointerPosRef.current.y + 16).toFixed(1)}px, 0)`;
    }

    if (snap.startAgainVisible !== textKRef.current.startAgainRef) {
      textKRef.current.startAgainRef = snap.startAgainVisible;
      setStartAgainShown(snap.startAgainVisible);
    }
  }, []);

  useEffect(() => {
    reducedMotionRef.current =
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const mount = canvasMountRef.current;
    if (!mount) return;
    const controller = new AuvaneSceneController(mount, {
      onReady: () => setReady(true),
      onFrame: handleFrame,
      onSoundToggle: (on) => setSoundOn(on),
    });
    controllerRef.current = controller;
    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, [handleFrame]);

  useEffect(() => {
    const spec = hoveredTouch ? LABELS.find((l) => l.interactive === hoveredTouch) : null;
    controllerRef.current?.setTouchHoverTilt(spec?.hoverTilt ?? null);
  }, [hoveredTouch]);

  // E-commerce handlers
  const handleAddToCart = (product: ProductRecord) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      if (existing) {
        return prev.map((i) =>
          i.productId === product.id
            ? { ...i, quantity: Math.min(product.stock, i.quantity + 1) }
            : i,
        );
      }
      return [...prev, { productId: product.id, quantity: 1 }];
    });
  };

  const handleUpdateCartQty = (productId: string, delta: number) => {
    const prod = products.find((p) => p.id === productId);
    setCart((prev) =>
      prev
        .map((i) =>
          i.productId === productId
            ? {
                ...i,
                quantity: Math.min(prod?.stock ?? 20, i.quantity + delta),
              }
            : i,
        )
        .filter((i) => i.quantity > 0),
    );
  };

  const handleUpdateCheckoutQty = (productId: string, delta: number) => {
    const prod = products.find((p) => p.id === productId);
    setCheckoutItems((prev) =>
      prev.map((i) =>
        i.productId === productId
          ? {
              ...i,
              quantity: Math.max(1, Math.min(prod?.stock ?? 20, i.quantity + delta)),
            }
          : i,
      ),
    );
  };

  const startCheckoutForItems = (items: CartItem[]) => {
    setCartOpen(false);
    setPanel('none');
    setMenuOpen(false);
    setAccountMenuOpen(false);
    if (!user) {
      setPendingCheckoutItems(items);
      setAuthTab('signin');
      setOverlay('auth');
      return;
    }
    setCheckoutItems(items);
    setOverlay('checkout');
  };

  const handleOrderNowProduct = (product: ProductRecord) => {
    startCheckoutForItems([{ productId: product.id, quantity: 1 }]);
  };

  const handleHeroOrderNow = () => {
    setPanel('none');
    setMenuOpen(false);
    setAccountMenuOpen(false);
    // Open collection selector if multiple products exist, or direct checkout for featured pair
    setOverlay('catalog');
  };

  const handleAuthenticated = (authedUser: PublicUser) => {
    setUser(authedUser);
    if (pendingCheckoutItems && pendingCheckoutItems.length > 0) {
      setCheckoutItems(pendingCheckoutItems);
      setPendingCheckoutItems(null);
      setOverlay('checkout');
    } else {
      setDashboardTab('orders');
      setOverlay('dashboard');
    }
  };

  const handleLogout = async () => {
    await auvaneApi.logout();
    setUser(null);
    setAccountMenuOpen(false);
    setOverlay('none');
    setPendingCheckoutItems(null);
  };

  const handleOrderPlaced = (order: OrderRecord) => {
    setLastOrder(order);
    setCart((prev) =>
      prev.filter(
        (ci) => !order.items.some((oi) => oi.productId === ci.productId),
      ),
    );
    setOverlay('order-success');
    void loadProducts();
  };

  const handleTouchClick = (kind: 'volume' | 'mode' | 'link') => {
    setRippleTouch(kind);
    window.setTimeout(() => setRippleTouch((cur) => (cur === kind ? null : cur)), 920);
    controllerRef.current?.triggerBurst(0.95, 0.45);
    if (kind === 'volume') {
      setVolumeStep((prev) => {
        const next = prev >= 5 ? 1 : prev + 1;
        controllerRef.current?.setVolumeStep(next);
        return next;
      });
    } else if (kind === 'mode') {
      setRoomMode((prev) => {
        const next: RoomMode =
          prev === 'room' ? 'cafe' : prev === 'cafe' ? 'music' : 'room';
        controllerRef.current?.setRoomMode(next);
        return next;
      });
    } else {
      setPhoneLinked((prev) => !prev);
    }
  };

  const openPanel = (next: 'specs' | 'ask', opener: HTMLButtonElement | null) => {
    if (panel === next) {
      setPanel('none');
      opener?.focus();
      return;
    }
    lastPanelOpenerRef.current = opener;
    setMenuOpen(false);
    setAccountMenuOpen(false);
    setPanel(next);
  };

  const featuredProduct = products.find((p) => p.featured) ?? products[0] ?? null;

  return (
    <div ref={stageRef} className="auvane-stage">
      {/* Isolated WebGL 3D Canvas */}
      <div ref={canvasMountRef} className="auvane-canvas-mount" />

      {/* Leader lines SVG layer */}
      <div className="auvane-label-layer" aria-hidden="true">
        <svg className="auvane-leader-svg">
          {LABELS.map((spec) => (
            <g key={spec.id}>
              <path
                ref={(el) => {
                  leaderPathRefs.current[spec.id] = el;
                }}
                fill="none"
                stroke="#f4efea"
                strokeWidth="1"
                style={{ opacity: 0 }}
              />
              <circle
                ref={(el) => {
                  leaderDotRefs.current[spec.id] = el;
                }}
                r="2.4"
                fill="#f4efea"
                style={{ opacity: 0 }}
              />
            </g>
          ))}
        </svg>
      </div>

      {/* Labels */}
      <div className="auvane-label-layer">
        {LABELS.map((spec) => (
          <div
            key={spec.id}
            ref={(el) => {
              labelItemRefs.current[spec.id] = el;
            }}
            className="auvane-label-item text-shadow-auvane"
            style={{ opacity: 0, visibility: 'hidden' }}
          >
            {spec.interactive ? (
              <button
                type="button"
                className={`auvane-label-btn${
                  hoveredTouch === spec.interactive ? ' is-active' : ''
                }`}
                onMouseEnter={() => setHoveredTouch(spec.interactive!)}
                onMouseLeave={() => setHoveredTouch(null)}
                onFocus={() => setHoveredTouch(spec.interactive!)}
                onBlur={() => setHoveredTouch(null)}
                onClick={() => handleTouchClick(spec.interactive!)}
              >
                {getLabelText(spec.id)}
                <span className="auvane-label-underline" aria-hidden="true" />
              </button>
            ) : (
              <span>{getLabelText(spec.id)}</span>
            )}
          </div>
        ))}
      </div>

      {/* Interactive touch hotspots */}
      {(['volume', 'mode', 'link'] as const).map((kind) => {
        const isLinked = kind === 'link' && phoneLinked;
        const isHov = hoveredTouch === kind;
        const isRip = rippleTouch === kind;
        return (
          <button
            key={kind}
            ref={(el) => {
              hotspotRefs.current[kind] = el;
            }}
            type="button"
            data-hov={isHov ? '1' : '0'}
            aria-label={
              kind === 'volume'
                ? `Adjust volume, currently ${volumeStep} of 5`
                : kind === 'mode'
                  ? `Switch room mode, currently ${roomMode}`
                  : phoneLinked
                    ? 'Disconnect phone link'
                    : 'Connect phone link'
            }
            className={`auvane-hotspot${isHov ? ' is-hovered' : ''}${
              isLinked ? ' is-linked' : ''
            }${isRip ? ' is-ripple' : ''}`}
            style={{ opacity: 0, pointerEvents: 'none' }}
            onMouseEnter={() => setHoveredTouch(kind)}
            onMouseLeave={() => setHoveredTouch(null)}
            onFocus={() => setHoveredTouch(kind)}
            onBlur={() => setHoveredTouch(null)}
            onClick={() => handleTouchClick(kind)}
          />
        );
      })}

      {/* Section Headlines & Short Copy */}
      {SECTIONS.map((sec, idx) => {
        const HeadingTag = sec.headingTag;
        return (
          <div key={sec.id}>
            <HeadingTag
              ref={(el) => {
                headlineRefs.current[idx] = el;
              }}
              className="auvane-headline-slot text-shadow-auvane"
              style={{ opacity: 0, visibility: 'hidden' }}
            >
              {sec.headlineLines[0]}
              <br />
              {sec.headlineLines[1]}
            </HeadingTag>
            <p
              ref={(el) => {
                copyRefs.current[idx] = el;
              }}
              className="auvane-copy-slot text-shadow-auvane"
              style={{ opacity: 0, visibility: 'hidden' }}
            >
              <span className="auvane-copy-desktop">
                {sec.copyLines.map((ln, li) => (
                  <span key={ln}>
                    {li > 0 && <br />}
                    {ln}
                  </span>
                ))}
              </span>
              <span className="auvane-copy-mobile">{sec.copyFlat}</span>
            </p>
          </div>
        );
      })}

      {/* Floating sound hint */}
      <div
        ref={soundHintRef}
        className="auvane-sound-hint text-shadow-auvane"
        style={{ opacity: 0 }}
        aria-hidden="true"
      >
        [ CLICK FOR SOUND ]
      </div>

      {/* Menu Pill & Expanding Drawer (Top Left) */}
      <div
        ref={menuShellRef}
        className={`auvane-menu-shell auvane-boot-top${menuOpen ? ' is-open' : ''}`}
      >
        <button
          ref={menuBtnRef}
          type="button"
          className="auvane-menu-trigger"
          aria-expanded={menuOpen}
          aria-controls="auvane-menu-nav"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          onClick={() => {
            setPanel('none');
            setAccountMenuOpen(false);
            setMenuOpen((o) => !o);
          }}
        >
          <span>MENU</span>
          <span className="auvane-dots-grid" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
            <span />
            <span />
          </span>
        </button>

        <nav
          id="auvane-menu-nav"
          className="auvane-menu-drawer"
          aria-label="Sections"
          aria-hidden={!menuOpen}
        >
          <div className="auvane-menu-inner">
            <div className="auvane-menu-divider" aria-hidden="true" />
            {MENU_LINKS.map((item, idx) => (
              <button
                key={item.label}
                type="button"
                tabIndex={menuOpen ? 0 : -1}
                className="auvane-menu-link"
                style={{ transitionDelay: menuOpen ? `${idx * 0.05}s` : '0s' }}
                onClick={() => {
                  setMenuOpen(false);
                  controllerRef.current?.navigateTo(item.target);
                }}
              >
                {item.label}
              </button>
            ))}
            <div className="flex flex-wrap gap-x-5 gap-y-2 mt-4">
              <button
                type="button"
                tabIndex={menuOpen ? 0 : -1}
                className="auvane-menu-specs-btn mt-0"
                onClick={() => {
                  setMenuOpen(false);
                  setOverlay('catalog');
                }}
              >
                [ SHOP ]
              </button>
              <button
                type="button"
                tabIndex={menuOpen ? 0 : -1}
                className="auvane-menu-specs-btn mt-0"
                onClick={() => openPanel('specs', specsBtnRef.current)}
              >
                [ VIEW SPECS ]
              </button>
              <button
                type="button"
                tabIndex={menuOpen ? 0 : -1}
                className="auvane-menu-specs-btn mt-0"
                onClick={() => {
                  setMenuOpen(false);
                  if (user) {
                    setDashboardTab('orders');
                    setOverlay('dashboard');
                  } else {
                    setAuthTab('signin');
                    setOverlay('auth');
                  }
                }}
              >
                {user ? '[ ACCOUNT ]' : '[ SIGN IN ]'}
              </button>
              <button
                type="button"
                tabIndex={menuOpen ? 0 : -1}
                className="auvane-menu-specs-btn mt-0"
                onClick={() => {
                  setMenuOpen(false);
                  setOverlay('admin');
                }}
              >
                [ ADMIN ]
              </button>
            </div>
          </div>
        </nav>
      </div>

      {/* Top-Right Navigation Cluster: Sound | Account / Sign In | Shopping Bag | AUVANE Logo */}
      <div className="auvane-top-right auvane-boot-top">
        <button
          type="button"
          className={`auvane-sound-btn${soundOn ? ' is-on' : ''}`}
          aria-pressed={soundOn}
          aria-label={soundOn ? 'Mute ambient sound' : 'Play ambient sound'}
          onClick={() => {
            const next = controllerRef.current?.toggleSound() ?? false;
            setSoundOn(next);
          }}
        >
          <span>Sound</span>
          <SoundWaveIcon playing={soundOn} />
        </button>

        {/* Account / Sign In Icon + Dropdown */}
        <div ref={accountWrapRef} className="relative">
          <button
            type="button"
            className="auvane-nav-icon-btn"
            aria-expanded={accountMenuOpen}
            aria-haspopup="menu"
            aria-label={user ? `Account menu for ${user.fullName}` : 'Account and Sign In'}
            onClick={() => {
              setMenuOpen(false);
              setPanel('none');
              setAccountMenuOpen((o) => !o);
            }}
          >
            <User className="w-4 h-4 shrink-0" strokeWidth={1.7} />
            <span className="auvane-nav-label-desktop">
              {user ? user.fullName.split(' ')[0] : 'Sign In'}
            </span>
          </button>

          {accountMenuOpen && (
            <div className="auvane-account-dropdown" role="menu" aria-label="Account options">
              {user ? (
                <>
                  <div className="px-3 py-2 border-b border-[rgba(244,226,212,0.12)] mb-1">
                    <p className="m-0 text-[13px] font-medium text-[#f4efea] truncate">
                      {user.fullName}
                    </p>
                    <p className="m-0 text-[11px] text-[#cdbfb5] truncate">
                      {user.email}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    className="auvane-dropdown-item"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      setDashboardTab('orders');
                      setOverlay('dashboard');
                    }}
                  >
                    <LayoutDashboard className="w-4 h-4 text-[#e3c8b4]" />
                    My Dashboard &amp; Orders
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="auvane-dropdown-item"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      setOverlay('admin');
                    }}
                  >
                    <ShieldCheck className="w-4 h-4 text-[#e3c8b4]" />
                    Admin Orders
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="auvane-dropdown-item"
                    onClick={handleLogout}
                  >
                    <LogOut className="w-4 h-4 text-[#cdbfb5]" />
                    Log Out
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    className="auvane-dropdown-item"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      setPendingCheckoutItems(null);
                      setAuthTab('signin');
                      setOverlay('auth');
                    }}
                  >
                    <User className="w-4 h-4 text-[#e3c8b4]" />
                    Sign In
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="auvane-dropdown-item"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      setPendingCheckoutItems(null);
                      setAuthTab('signup');
                      setOverlay('auth');
                    }}
                  >
                    <UserPlus className="w-4 h-4 text-[#e3c8b4]" />
                    Create Account
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="auvane-dropdown-item"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      setPendingCheckoutItems(null);
                      setAuthTab('forgot');
                      setOverlay('auth');
                    }}
                  >
                    <KeyRound className="w-4 h-4 text-[#cdbfb5]" />
                    Forgot Password
                  </button>
                  <div className="h-[1px] bg-[rgba(244,226,212,0.12)] my-1" />
                  <button
                    type="button"
                    role="menuitem"
                    className="auvane-dropdown-item"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      setOverlay('admin');
                    }}
                  >
                    <ShieldCheck className="w-4 h-4 text-[#cdbfb5]" />
                    Admin Console
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Shopping Bag / Cart Icon + Count Badge */}
        <button
          type="button"
          className="auvane-nav-icon-btn"
          aria-label={`Shopping bag, ${cartCount} items`}
          onClick={() => {
            setAccountMenuOpen(false);
            setMenuOpen(false);
            setPanel('none');
            setCartOpen(true);
          }}
        >
          <ShoppingBag className="w-4 h-4 shrink-0" strokeWidth={1.7} />
          {cartCount > 0 && (
            <span className="auvane-cart-badge" aria-hidden="true">
              {cartCount}
            </span>
          )}
        </button>

        {/* AUVANE Brand Logo */}
        <button
          type="button"
          className="auvane-logo-btn"
          aria-label="Auvane home"
          onClick={() => {
            setMenuOpen(false);
            setAccountMenuOpen(false);
            setPanel('none');
            setOverlay('none');
            controllerRef.current?.navigateTo(0);
          }}
        >
          <svg
            className="auvane-logo-mark"
            viewBox="0 0 26 18"
            fill="currentColor"
            aria-hidden="true"
          >
            <circle cx="2.5" cy="3" r="1.9" />
            <circle cx="13" cy="3" r="1.9" />
            <circle cx="23.5" cy="3" r="1.9" />
            <circle cx="2.5" cy="15" r="1.9" />
            <circle cx="13" cy="15" r="1.9" />
            <circle cx="23.5" cy="15" r="1.9" />
          </svg>
          <span>AUVANE</span>
        </button>
      </div>

      {/* [ VIEW SPECS ] bottom centre */}
      <button
        ref={specsBtnRef}
        type="button"
        className="auvane-specs-trigger text-shadow-auvane auvane-boot-bottom-l"
        aria-expanded={panel === 'specs'}
        aria-controls="auvane-specs-panel"
        onClick={() => openPanel('specs', specsBtnRef.current)}
      >
        <span className="auvane-specs-bracket auvane-specs-bracket-l" aria-hidden="true">
          [
        </span>
        <span className="mx-2">VIEW SPECS</span>
        <span className="auvane-specs-bracket auvane-specs-bracket-r" aria-hidden="true">
          ]
        </span>
      </button>

      {/* Bottom Right CTA Group: Prominent ORDER NOW + Ask Auvane */}
      <div className="auvane-bottom-cta-group auvane-boot-bottom-r">
        <button
          type="button"
          onClick={handleHeroOrderNow}
          className="auvane-order-now-cta"
        >
          ORDER NOW
        </button>
        <button
          ref={askBtnRef}
          type="button"
          className="auvane-ask-trigger"
          aria-expanded={panel === 'ask'}
          aria-controls="auvane-ask-panel"
          onClick={() => openPanel('ask', askBtnRef.current)}
        >
          Ask Auvane
        </button>
      </div>

      {/* [ START AGAIN ] inside the final ring */}
      <button
        type="button"
        className="auvane-start-again text-shadow-auvane"
        style={{
          opacity: startAgainShown ? 1 : 0,
          pointerEvents: startAgainShown ? 'auto' : 'none',
        }}
        tabIndex={startAgainShown ? 0 : -1}
        aria-hidden={!startAgainShown}
        onClick={() => {
          setMenuOpen(false);
          setPanel('none');
          controllerRef.current?.startAgain();
        }}
      >
        [ START AGAIN ]
      </button>

      {/* Specs Panel with ORDER NOW & Add to Bag */}
      <div
        id="auvane-specs-panel"
        ref={specsPanelRef}
        role="dialog"
        aria-label="Specifications"
        aria-hidden={panel !== 'specs'}
        className={`auvane-panel auvane-panel-specs${panel === 'specs' ? ' is-open' : ''}`}
      >
        <div className="flex items-center justify-between mb-5">
          <h3 className="m-0 text-[15px] font-medium tracking-[-0.01em] text-[#f4efea]">
            Specifications
          </h3>
          <button
            type="button"
            tabIndex={panel === 'specs' ? 0 : -1}
            aria-label="Close specifications"
            onClick={() => {
              setPanel('none');
              lastPanelOpenerRef.current?.focus();
            }}
            className="w-8 h-8 -mr-1.5 inline-flex items-center justify-center rounded-full text-[#cdbfb5] hover:text-[#f4efea] transition-colors cursor-pointer bg-transparent border-0"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>
        <dl className="m-0 divide-y divide-[rgba(244,226,212,0.16)]">
          {SPECS_ROWS.map((row) => (
            <div
              key={row.term}
              className="flex items-baseline justify-between gap-4 py-2.5 text-[14px]"
            >
              <dt className="text-[#cdbfb5] shrink-0">{row.term}</dt>
              <dd className="m-0 text-right text-[#f4efea] tabular-nums">
                {row.value}
              </dd>
            </div>
          ))}
        </dl>
        <div className="flex gap-2.5 mt-5 pt-4 border-t border-[rgba(244,226,212,0.14)]">
          <button
            type="button"
            tabIndex={panel === 'specs' ? 0 : -1}
            onClick={() =>
              featuredProduct
                ? handleOrderNowProduct(featuredProduct)
                : setOverlay('catalog')
            }
            className="auvane-btn-primary flex-1 py-2.5 text-[12px] tracking-[0.06em]"
          >
            ORDER NOW
          </button>
          <button
            type="button"
            tabIndex={panel === 'specs' ? 0 : -1}
            onClick={() => {
              setPanel('none');
              setOverlay('catalog');
            }}
            className="auvane-btn-secondary px-4 py-2.5 text-[12px]"
          >
            All Finishes
          </button>
        </div>
      </div>

      {/* Ask Auvane Panel */}
      <div
        id="auvane-ask-panel"
        ref={askPanelRef}
        role="dialog"
        aria-label="Ask Auvane"
        aria-hidden={panel !== 'ask'}
        className={`auvane-panel auvane-panel-ask${panel === 'ask' ? ' is-open' : ''}`}
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="m-0 text-[15px] font-medium tracking-[-0.01em] text-[#f4efea]">
            Ask Auvane
          </h3>
          <button
            type="button"
            tabIndex={panel === 'ask' ? 0 : -1}
            aria-label="Close questions"
            onClick={() => {
              setPanel('none');
              lastPanelOpenerRef.current?.focus();
            }}
            className="w-8 h-8 -mr-1.5 inline-flex items-center justify-center rounded-full text-[#cdbfb5] hover:text-[#f4efea] transition-colors cursor-pointer bg-transparent border-0"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        <p className="m-0 mb-5 min-h-[68px] text-[15px] leading-[1.45] text-[#f4efea]">
          {typedAnswer}
        </p>

        <div className="flex flex-col border-t border-[rgba(244,226,212,0.16)] divide-y divide-[rgba(244,226,212,0.14)]">
          {ASK_QUESTIONS.map((item, idx) => (
            <button
              key={item.q}
              type="button"
              tabIndex={panel === 'ask' ? 0 : -1}
              onClick={() => setSelectedQuestion(idx)}
              className={`text-left bg-transparent border-0 py-3 px-0 text-[14px] cursor-pointer transition-colors ${
                selectedQuestion === idx
                  ? 'text-[#ffd9c2]'
                  : 'text-[#cdbfb5] hover:text-[#f4efea]'
              }`}
            >
              {item.q}
            </button>
          ))}
        </div>
      </div>

      {/* Slim custom scrollbar */}
      <div
        ref={trackRef}
        className="auvane-scrollbar-track"
        aria-hidden="true"
        onPointerDown={(e) => {
          isDraggingScrollRef.current = true;
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          controllerRef.current?.scrollToFraction(
            clamp(e.clientY / Math.max(1, window.innerHeight), 0, 1),
          );
        }}
        onPointerMove={(e) => {
          if (!isDraggingScrollRef.current) return;
          controllerRef.current?.scrollToFraction(
            clamp(e.clientY / Math.max(1, window.innerHeight), 0, 1),
          );
        }}
        onPointerUp={() => {
          isDraggingScrollRef.current = false;
        }}
        onPointerCancel={() => {
          isDraggingScrollRef.current = false;
        }}
      >
        <div ref={thumbRef} className="auvane-scrollbar-thumb" />
      </div>

      {/* Commerce & Account Overlays */}
      <CatalogOverlay
        open={overlay === 'catalog'}
        products={products}
        onClose={() => setOverlay('none')}
        onAddToCart={handleAddToCart}
        onOrderNow={handleOrderNowProduct}
      />

      <AuthModal
        open={overlay === 'auth'}
        initialTab={authTab}
        checkoutPending={Boolean(pendingCheckoutItems && pendingCheckoutItems.length > 0)}
        onClose={() => setOverlay('none')}
        onAuthenticated={handleAuthenticated}
        onTabChange={setAuthTab}
      />

      <CartDrawer
        open={cartOpen}
        items={cart}
        products={products}
        onClose={() => setCartOpen(false)}
        onUpdateQty={handleUpdateCartQty}
        onRemove={(productId) =>
          setCart((prev) => prev.filter((i) => i.productId !== productId))
        }
        onBrowseCollection={() => setOverlay('catalog')}
        onCheckout={() => startCheckoutForItems(cart)}
      />

      {user && (
        <CheckoutModal
          open={overlay === 'checkout'}
          items={checkoutItems}
          products={products}
          user={user}
          onUpdateQty={handleUpdateCheckoutQty}
          onClose={() => setOverlay('none')}
          onOrderPlaced={handleOrderPlaced}
        />
      )}

      <OrderSuccessModal
        order={overlay === 'order-success' ? lastOrder : null}
        onClose={() => setOverlay('none')}
        onViewMyOrders={() => {
          setDashboardTab('orders');
          setOverlay('dashboard');
        }}
      />

      {user && (
        <CustomerDashboard
          open={overlay === 'dashboard'}
          user={user}
          initialTab={dashboardTab}
          onTabChange={setDashboardTab}
          onClose={() => setOverlay('none')}
          onUserUpdated={setUser}
          onLogout={handleLogout}
          onShopNow={() => setOverlay('catalog')}
        />
      )}

      <AdminDashboard
        open={overlay === 'admin'}
        onClose={() => setOverlay('none')}
        onProductsChanged={loadProducts}
      />

      {/* Solid Loading Screen */}
      <LoadingScreen ready={ready} />
    </div>
  );
}
