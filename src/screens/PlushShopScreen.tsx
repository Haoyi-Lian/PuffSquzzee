import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Minus, Plus, ShoppingBag, ShoppingCart, Trash2, X } from 'lucide-react';
import { tr, type AppLanguage } from '../i18n';

const categories = [
  { id: 'all', en: 'All plushies', zh: '全部玩偶' },
  { id: 'huggable', en: 'Cuddle collection', zh: '抱抱系列' },
  { id: 'classic', en: 'Classic characters', zh: '经典角色' },
  { id: 'desk', en: 'Desk companions', zh: '桌面伙伴' },
] as const;

const products = [
  { id: 'pumpkin-capybara', category: 'huggable', zh: '南瓜水豚', en: 'Pumpkin Capybara', price: 88, image: '/assets/shop/pumpkin-capybara.jpg', color: '#fff2cb', note: ['A round, sleepy companion in warm pumpkin colors.', '暖暖的南瓜配色，圆滚滚的困困表情。'] },
  { id: 'yellow-dino', category: 'huggable', zh: '奶龙', en: 'Nailong', price: 99, image: '/assets/shop/yellow-dino.jpg', color: '#f7eccf', note: ['A sunny yellow dinosaur with a big stitched smile.', '有着大大的刺绣笑脸和奶油色肚皮。'] },
  { id: 'doraemon', category: 'classic', zh: '哆啦 A 梦', en: 'Doraemon', price: 99, image: '/assets/shop/doraemon.jpg', color: '#e0f1fb', note: ['A bright blue plush with the familiar bell and pocket.', '蓝色毛绒搭配熟悉的小铃铛和口袋。'] },
  { id: 'captain-bird', category: 'desk', zh: '小鸟船长', en: 'Captain Bird', price: 65, image: '/assets/companions/generated/puff-bird-v5.png', color: '#dfeefb', contain: true, note: ['The PuffSqueeze bird in a little blue sweater.', 'PuffSqueeze 的蓝衣小鸟，陪在桌边。'] },
  { id: 'spaniel', category: 'desk', zh: '奶油垂耳狗', en: 'Cream Spaniel', price: 88, image: '/assets/companions/generated/dog-spaniel-v2.png', color: '#f7eadd', contain: true, note: ['A gentle little spaniel with soft floppy ears.', '软乎乎的垂耳和圆圆的小鼻子。'] },
] as const;

type Product = (typeof products)[number];
type Cart = Record<string, number>;
const maxQuantity = 99;

function readCart(key: string): Cart {
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? '{}');
    return Object.fromEntries(products.flatMap(({ id }) => {
      const quantity = stored?.[id];
      return Number.isInteger(quantity) && quantity > 0 ? [[id, Math.min(quantity, maxQuantity)]] : [];
    }));
  } catch {
    return {};
  }
}

function ProductImage({ product, name }: { product: Product; name: string }) {
  const contained = 'contain' in product && product.contain;
  return (
    <div className="aspect-[4/5] overflow-hidden" style={{ backgroundColor: product.color }}>
      <img src={product.image} alt={name} className={`h-full w-full ${contained ? 'object-contain p-4' : 'object-cover'}`} />
    </div>
  );
}

export default function PlushShopScreen({ language, userId }: { language: AppLanguage; userId: number }) {
  const t = (en: string, zh: string) => tr(language, en, zh);
  const key = `puffsqueeze_plush_cart_${userId}`;
  const [cart, setCart] = useState(() => readCart(key));
  const [category, setCategory] = useState<(typeof categories)[number]['id']>('all');
  const [sort, setSort] = useState('featured');
  const [panel, setPanel] = useState<Product | 'cart' | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const items = products.filter(product => cart[product.id]);
  const count = items.reduce((sum, product) => sum + cart[product.id], 0);
  const subtotal = items.reduce((sum, product) => sum + product.price * cart[product.id], 0);
  const visible = products.filter(product => category === 'all' || product.category === category);
  if (sort === 'low') visible.sort((a, b) => a.price - b.price);
  if (sort === 'high') visible.sort((a, b) => b.price - a.price);
  const productName = (product: Product) => product[language];

  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(cart)); } catch { /* Cart still works in memory. */ }
  }, [cart, key]);

  useEffect(() => {
    if (!panel || !dialog.current) return;
    if (!dialog.current.open) dialog.current.showModal();
    closeButton.current?.focus();
  }, [panel]);

  function changeQuantity(id: string, delta: number) {
    setCart(current => {
      const next = { ...current };
      const quantity = Math.min(maxQuantity, (current[id] ?? 0) + delta);
      if (quantity > 0) next[id] = quantity;
      else delete next[id];
      return next;
    });
  }

  const primary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-primary px-5 py-2 text-sm font-bold text-on-primary hover:brightness-95 disabled:opacity-50';
  const icon = 'inline-grid size-10 shrink-0 place-items-center rounded-full border border-outline-variant/30 bg-white hover:bg-primary-container/30 disabled:opacity-40';

  return (
    <section className="mx-auto max-w-[1440px] px-4 pb-28 pt-20 text-on-surface sm:px-8">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-white/80 bg-primary-container/45 px-5 py-6 sm:px-8">
        <div>
          <h1 className="font-serif text-3xl sm:text-4xl">{t('Plush Shop', '玩偶商城')}</h1>
          <p className="mt-2 text-sm text-on-surface-variant">{t('Find a soft companion for your space.', '挑一只毛绒伙伴，陪在你身边。')}</p>
        </div>
        <button type="button" className={primary} onClick={() => setPanel('cart')}>
          <ShoppingCart size={18} aria-hidden="true" />{t('Cart', '购物车')} · {count}
        </button>
      </header>

      <div className="my-5 flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label={t('Plush categories', '玩偶分类')} className="flex flex-wrap gap-2">
          {categories.map(item => (
            <button key={item.id} type="button" aria-pressed={category === item.id} onClick={() => setCategory(item.id)}
              className={`rounded-full border px-4 py-2 text-sm font-semibold ${category === item.id ? 'border-primary bg-primary text-on-primary' : 'border-outline-variant/25 bg-white/75 hover:bg-white'}`}>
              {item[language]}
            </button>
          ))}
        </div>
        <select aria-label={t('Sort products', '商品排序')} value={sort} onChange={event => setSort(event.target.value)}
          className="rounded-full border border-outline-variant/30 bg-white/80 px-3 py-2 text-sm">
          <option value="featured">{t('Featured', '默认排序')}</option>
          <option value="low">{t('Price: low to high', '价格从低到高')}</option>
          <option value="high">{t('Price: high to low', '价格从高到低')}</option>
        </select>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
        {visible.map(product => (
          <button key={product.id} type="button" aria-label={t(`View ${product.en}`, `查看${product.zh}`)}
            onClick={() => setPanel(product)}
            className="group overflow-hidden rounded-2xl border border-outline-variant/20 bg-white/90 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
            <ProductImage product={product} name={productName(product)} />
            <span className="block p-3 sm:p-4">
              <span className="block text-sm font-bold sm:text-base">{productName(product)}</span>
              <span className="mt-1 block text-xs text-on-surface-variant">{categories.find(item => item.id === product.category)?.[language]}</span>
              <span className="mt-2 flex items-center justify-between gap-1 font-bold text-[#a34424]">
                <span>¥{product.price}</span><ArrowUpRight size={16} aria-hidden="true" />
              </span>
            </span>
          </button>
        ))}
      </div>
      <p role="status" className="sr-only">{announcement}</p>

      <dialog ref={dialog} aria-labelledby="plush-panel-title" onClose={() => setPanel(null)}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-3xl border border-outline-variant/25 bg-background p-0 text-on-surface shadow-2xl backdrop:bg-black/35">
        {panel && (
          <>
            <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-outline-variant/20 bg-background px-5 py-3">
              <h2 id="plush-panel-title" className="text-lg font-bold">{panel === 'cart' ? t('Shopping cart', '购物车') : productName(panel)}</h2>
              <button ref={closeButton} type="button" className={icon} aria-label={t('Close', '关闭')} onClick={() => dialog.current?.close()}><X size={18} /></button>
            </div>
            {panel === 'cart' ? (
              <div className="p-5">
                {!items.length ? (
                  <div className="grid justify-items-center gap-3 py-8 text-center">
                    <ShoppingBag size={32} aria-hidden="true" />
                    <p>{t('Your cart is empty.', '购物车还是空的。')}</p>
                    <button type="button" className={primary} onClick={() => dialog.current?.close()}>{t('Browse plushies', '去挑玩偶')}</button>
                  </div>
                ) : (
                  <>
                    <ul className="divide-y divide-outline-variant/25">
                      {items.map(product => (
                        <li key={product.id} className="flex items-start gap-3 py-3">
                          <img src={product.image} alt="" className="size-14 shrink-0 rounded-xl object-cover sm:size-16" />
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold">{productName(product)}</p>
                            <p className="text-sm text-on-surface-variant">¥{product.price}</p>
                            <div className="mt-2 flex items-center gap-2">
                              <button type="button" className={icon} aria-label={t(`Decrease ${product.en}`, `减少${product.zh}数量`)} disabled={cart[product.id] === 1} onClick={() => changeQuantity(product.id, -1)}><Minus size={15} /></button>
                              <span className="min-w-5 text-center tabular-nums" aria-live="polite">{cart[product.id]}</span>
                              <button type="button" className={icon} aria-label={t(`Increase ${product.en}`, `增加${product.zh}数量`)} disabled={cart[product.id] === maxQuantity} onClick={() => changeQuantity(product.id, 1)}><Plus size={15} /></button>
                            </div>
                          </div>
                          <div className="grid justify-items-end gap-2 font-bold">
                            <span>¥{product.price * cart[product.id]}</span>
                            <button type="button" className={icon} aria-label={t(`Remove ${product.en}`, `移除${product.zh}`)} onClick={() => changeQuantity(product.id, -maxQuantity)}><Trash2 size={16} /></button>
                          </div>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-4 flex justify-between rounded-2xl bg-primary-container/35 p-4 font-bold" aria-live="polite">
                      <span>{t('Subtotal', '商品合计')}</span><span>¥{subtotal}</span>
                    </p>
                  </>
                )}
              </div>
            ) : (
              <div className="grid gap-4 p-5 sm:grid-cols-2">
                <div className="overflow-hidden rounded-2xl"><ProductImage product={panel} name={productName(panel)} /></div>
                <div className="flex flex-col items-start justify-center gap-3">
                  <p className="text-2xl font-bold text-[#a34424]">¥{panel.price}</p>
                  <p className="text-sm leading-relaxed text-on-surface-variant">{t(panel.note[0], panel.note[1])}</p>
                  <button type="button" className={primary} disabled={cart[panel.id] === maxQuantity} onClick={() => {
                    changeQuantity(panel.id, 1);
                    setAnnouncement(t(`${panel.en} added to cart`, `已将${panel.zh}加入购物车`));
                    setPanel('cart');
                  }}>
                    <ShoppingCart size={18} aria-hidden="true" />{t('Add to cart', '加入购物车')}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </dialog>
    </section>
  );
}
