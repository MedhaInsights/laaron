/* Laaron storefront — frontend demo, no server or payment processing. */
'use strict';
const $ = (id) => document.getElementById(id);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const money = n => new Intl.NumberFormat('en-IN', {style:'currency',currency:'INR',maximumFractionDigits:0}).format(n);
const PREFIX = 'laaron-catalogue-v3:';
let storageWarning = false;
function read(key, fallback) {
  try { const v = JSON.parse(localStorage.getItem(PREFIX + key)); return v ?? fallback; }
  catch { return fallback; }
}
function write(key, value) {
  try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); return true; }
  catch { storageWarning = true; return false; }
}
function el(tag, text = '', cls = '') {
  const node = document.createElement(tag); node.textContent = text; if (cls) node.className = cls; return node;
}
function button(text, label, action, cls = '') {
  const b = el('button', text, cls); b.type = 'button'; b.setAttribute('aria-label', label); b.addEventListener('click', action); return b;
}
const cards = $$('.product-card');
const products = new Map(cards.map(card => {
  const d = card.dataset;
  const colours = $$('.colour-swatch',card).map(b => b.dataset.colour);
  return [d.id, {id:d.id, name:d.name, category:d.category, categoryLabel:card.querySelector('.product-category').textContent.trim(), price:Number(d.price), description:d.description, filterColours:d.colours.split(' '), sizeType:d.size, colours, ready:d.ready==='true', custom:d.custom==='true', image:card.querySelector('img').getAttribute('src'), card}];
}));
const validSize = (p, s) => p.sizeType === 'clothing' ? ['XS','S','M','L','XL'].includes(s) : s === 'Standard';
const MAX_QTY = 99;
const savedCart = read('cart', []);
let cart = [];
if (Array.isArray(savedCart)) for (const x of savedCart) {
  const p = products.get(x?.id);
  if (!p || !p.colours.includes(x.colour) || !validSize(p,x.size) || !Number.isInteger(x.quantity) || x.quantity < 1) continue;
  const match = cart.find(i => i.id===x.id && i.colour===x.colour && i.size===x.size);
  if (match) match.quantity = Math.min(MAX_QTY, match.quantity + x.quantity);
  else cart.push({id:x.id,colour:x.colour,size:x.size,quantity:Math.min(MAX_QTY,x.quantity)});
}
const savedLikes = read('wishlist', []);
let likes = new Set(Array.isArray(savedLikes) ? savedLikes.filter(id => products.has(id)) : []);
let wishlistOnly = false, advanced = {categories:[],ready:false,custom:false};
let currentProduct = null, colour = '', quantity = 1, toastTimer;
let activeLayer = null, returnFocus = null;
const layers = ['productModal','checkoutModal','successModal','accountModal','cartDrawer'];
const focusables = root => $$('a[href],button,input,select,textarea,[tabindex]',root).filter(x=> !x.disabled && x.tabIndex>=0 && x.getClientRects().length && getComputedStyle(x).visibility!=='hidden');
function toast(message) {
  $('toastMessage').textContent = message + (storageWarning ? ' (Browser storage unavailable; changes may not persist.)' : '');
  $('toastNotification').classList.add('show'); clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>$('toastNotification').classList.remove('show'),3200);
}
function showLayer(id) {
  if (!activeLayer) returnFocus = document.activeElement;
  for (const name of layers) {
    const node = $(name), open = name===id;
    node.classList.toggle('active',open); node.setAttribute('aria-hidden',String(!open)); node.inert = !open;
  }
  $('cartOverlay').classList.toggle('active',id==='cartDrawer');
  activeLayer=id; document.body.classList.add('no-scroll');
  $$('body > header, body > main, body > footer, body > .announcement-bar, body > #backToTop, body > .skip-link').forEach(n=>n.inert=true);
  requestAnimationFrame(()=> { if(activeLayer===id) (focusables($(id))[0] || $(id)).focus(); });
}
function closeLayer(restore = true) {
  for (const name of layers) { const n=$(name); n.classList.remove('active'); n.setAttribute('aria-hidden','true'); n.inert=true; }
  $('cartOverlay').classList.remove('active'); document.body.classList.remove('no-scroll');
  $$('body > header, body > main, body > footer, body > .announcement-bar, body > #backToTop, body > .skip-link').forEach(n=>n.inert=false);
  activeLayer=null; if(restore && returnFocus?.isConnected) returnFocus.focus(); returnFocus=null;
}
function scrollShop() { $('shop').scrollIntoView({block:'start'}); }
function togglePanel(panel, trigger, open) {
  $(panel).classList.toggle('active', open); $(trigger).setAttribute('aria-expanded',String(open));
}
function searchPanel(open) { togglePanel('searchPanel','searchToggle',open); if(open) $('searchInput').focus(); }
function mobilePanel(open) { togglePanel('mobileNavigation','mobileMenuToggle',open); }
function filterPanel(open) { togglePanel('advancedFilterPanel','filterToggle',open); }
function normalize(s) { return s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim(); }
function matchWord(hay,word) { return hay.includes(word) || (word.endsWith('s') && word.length>3 && hay.includes(word.slice(0,-1))); }
function applyFilters() {
  const query = normalize($('searchInput').value).split(' ').filter(Boolean);
  const category = $('categoryFilter').value, c = $('colourFilter').value, price = $('priceFilter').value;
  const range = price==='all' ? null : price.split('-').map(Number);
  let visible=0;
  for(const p of products.values()) {
    const hay=normalize([p.name,p.category,p.categoryLabel,p.description,...p.filterColours,p.ready?'ready to ship':'availability unconfirmed',p.custom?'custom enquiry':''].join(' '));
    const match = (!wishlistOnly || likes.has(p.id)) && (category==='all'||category===p.category) && (!advanced.categories.length||advanced.categories.includes(p.category)) && (c==='all'||p.filterColours.includes(c)) && (!range||(p.price>=range[0]&&p.price<=range[1])) && (!advanced.ready||p.ready) && (!advanced.custom||p.custom) && query.every(w=>matchWord(hay,w));
    p.card.hidden=!match; if(match) visible++;
  }
  $('productTotal').textContent=`${visible} ${visible===1?'lovely product':'lovely products'}${wishlistOnly?' · Wishlist':''}`;
  $('noResults').hidden=visible!==0; $('wishlistToggle').setAttribute('aria-pressed',String(wishlistOnly));
}
function sortProducts() {
  const mode=$('sortProducts').value, list=[...products.values()];
  if(mode==='low-high') list.sort((a,b)=>a.price-b.price);
  if(mode==='high-low') list.sort((a,b)=>b.price-a.price);
  if(mode==='name') list.sort((a,b)=>a.name.localeCompare(b.name));
  list.forEach(p=>$('productGrid').append(p.card));
}
function resetFilters({keepWishlist=false}={}) {
  for(const id of ['categoryFilter','colourFilter','priceFilter']) $(id).value='all';
  $('searchInput').value=''; $('sortProducts').value='featured';
  $$('#advancedFilterPanel input').forEach(b=>b.checked=false); advanced={categories:[],ready:false,custom:false};
  if(!keepWishlist) wishlistOnly=false; sortProducts(); applyFilters();
}
function updateLikes() {
  for(const p of products.values()) {
    const b=p.card.querySelector('.wishlist-button'), liked=likes.has(p.id);
    b.classList.toggle('liked',liked); b.setAttribute('aria-pressed',String(liked)); b.setAttribute('aria-label',`${liked?'Remove':'Save'} ${p.name} ${liked?'from':'to'} wishlist`);
    const i=b.querySelector('i'); i.className=`${liked?'fa-solid':'fa-regular'} fa-heart`;
  }
  $('wishlistCount').textContent=likes.size; $('wishlistToggle').setAttribute('aria-label',`Wishlist, ${likes.size} saved products`);
}
function selectSwatch(p,c) {
  $$('.colour-swatch',p.card).forEach(b=> {const selected=b.dataset.colour===c; b.classList.toggle('selected',selected); b.setAttribute('aria-pressed',String(selected));});
}
const fallbackImage = () => 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 500"><rect width="600" height="500" fill="#f3e9f6"/><circle cx="300" cy="195" r="92" fill="#d9c5e8"/><text x="300" y="224" text-anchor="middle" font-size="92" fill="#795d8e">✿</text><text x="300" y="330" text-anchor="middle" font-family="serif" font-size="30" fill="#584568">laaron.</text><text x="300" y="365" text-anchor="middle" font-family="sans-serif" font-size="17" fill="#795d8e">Photo unavailable</text></svg>`);
function protectImage(img) { img.addEventListener('error',()=>{if(!img.src.startsWith('data:')) img.src=fallbackImage(img.alt);}); if(img.complete && img.naturalWidth===0 && img.getAttribute('src')) img.src=fallbackImage(img.alt); }
function openProduct(p) {
  currentProduct=p; quantity=1; colour=p.card.querySelector('.colour-swatch.selected')?.dataset.colour || p.colours[0];
  $('modalProductImage').src=p.card.querySelector('img').src; $('modalProductImage').alt=p.name+' — reference design';
  $('modalProductName').textContent=p.name; $('modalProductCategory').textContent=p.categoryLabel; $('modalProductPrice').textContent=money(p.price);
  $('modalProductDescription').textContent=`${p.description} Reference design • Sample price • Stock, sizing and customisation to be confirmed.`;
  const sizeRequired=p.sizeType==='clothing';
  $('modalSizeGroup').hidden=!sizeRequired; $('modalSize').value=sizeRequired?'M':'Standard'; $('modalSize').options[0].disabled=sizeRequired;
  const choices=$('modalColourOptions'); choices.replaceChildren();
  for(const c of p.colours) {const b=button(c,`Colour ${c}`,()=>{colour=c; selectSwatch(p,c); $$('#modalColourOptions button').forEach(x=>{const yes=x.textContent===c;x.classList.toggle('selected',yes);x.setAttribute('aria-pressed',String(yes));});}); b.classList.toggle('selected',c===colour);b.setAttribute('aria-pressed',String(c===colour));choices.append(b);}
  updateQuantity(); showLayer('productModal');
}
function updateQuantity(){ $('modalQuantity').textContent=quantity; $('modalQuantityMinus').disabled=quantity<=1; $('modalQuantityPlus').disabled=quantity>=MAX_QTY; }
function total(){return cart.reduce((n,i)=>n+products.get(i.id).price*i.quantity,0);}
function count(){return cart.reduce((n,i)=>n+i.quantity,0);}
function saveCart(){write('cart',cart); renderCart();}
function renderCart(){
  $('cartCount').textContent=count(); $('cartHeaderCount').textContent=`(${count()})`; $('cartSubtotal').textContent=money(total()); $('checkoutTotal').textContent=money(total()); $('checkoutButton').disabled=!cart.length;
  const root=$('cartItems'); $$('.cart-item',root).forEach(n=>n.remove()); $('emptyCart').hidden=cart.length>0;
  for(const [index,item] of cart.entries()){
    const p=products.get(item.id), row=el('div','','cart-item'), img=el('img'); img.alt=p.name; img.src=p.card.querySelector('img').src; protectImage(img);
    const details=el('div'); details.append(el('h4',p.name),el('p',`${item.colour}${item.size==='Standard'?'':` · Size ${item.size}`}`),el('strong',money(p.price*item.quantity)));
    const q=el('div','','cart-item-quantity'); const minus=button('−',`Decrease ${p.name} quantity`,()=>changeQuantity(index,-1,'minus')); const plus=button('+',`Increase ${p.name} quantity`,()=>changeQuantity(index,1,'plus')); plus.disabled=item.quantity>=MAX_QTY;
    minus.dataset.qty='minus';plus.dataset.qty='plus'; q.append(minus,el('span',String(item.quantity)),plus);details.append(q);
    const remove=button('×',`Remove ${p.name}`,()=>{cart.splice(index,1);saveCart();focusCart(index);toast('Removed from your bag.');},'remove-cart-item'); row.append(img,details,remove); root.append(row);
  }
}
function focusCart(index,which='minus'){const rows=$$('.cart-item');(rows[Math.min(index,rows.length-1)]?.querySelector(`[data-qty="${which}"]:not(:disabled)`)||$('closeCart')).focus();}
function changeQuantity(index,delta,which){const item=cart[index]; if(!item)return;item.quantity+=delta;if(item.quantity<1)cart.splice(index,1);else item.quantity=Math.min(item.quantity,MAX_QTY); saveCart();focusCart(index,which);}
function addProduct(){const p=currentProduct;if(!p)return;const size=$('modalSize').value;if(!validSize(p,size)||!p.colours.includes(colour))return;
  const existing=cart.find(i=>i.id===p.id&&i.colour===colour&&i.size===size); if((existing?.quantity||0)+quantity>MAX_QTY){toast('Maximum 99 of each variant per demo order.');return;}
  if(existing)existing.quantity+=quantity;else cart.push({id:p.id,colour,size,quantity});saveCart();showLayer('cartDrawer');toast(`${p.name} added to your bag!`);
}
function formText(form){return Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,String(v).trim()]));}
function validateText(form){for(const n of $$('input[required],textarea[required]',form)){n.value=n.value.trim();}return form.reportValidity();}
function demoId(prefix){return `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2,6).toUpperCase()}`;}
function recordDemo(key, entry){let list=read(key,[]); if(!Array.isArray(list))list=[];return write(key,[...list.slice(-49),entry]);}
// Events: all controls match the original HTML IDs and classes.
$('searchToggle').onclick=()=>searchPanel(!$('searchPanel').classList.contains('active'));
$('clearSearch').onclick=()=>{$('searchInput').value='';applyFilters();$('searchInput').focus();};
$('searchInput').addEventListener('input',applyFilters); $('searchInput').addEventListener('keydown',e=>{if(e.key==='Enter'){searchPanel(false);scrollShop();$('categoryFilter').focus({preventScroll:true});}});
$$('[data-search]').forEach(b=>b.onclick=()=>{$('searchInput').value=b.dataset.search;applyFilters();searchPanel(false);scrollShop();});
$('mobileMenuToggle').onclick=()=>mobilePanel(!$('mobileNavigation').classList.contains('active'));
$$('#mobileNavigation a').forEach(a=>a.addEventListener('click',()=>mobilePanel(false)));
$$('[data-category-link]').forEach(a=>a.addEventListener('click',()=>{resetFilters();$('categoryFilter').value=a.dataset.categoryLink;applyFilters();mobilePanel(false);searchPanel(false);}));
for(const id of ['categoryFilter','colourFilter','priceFilter']) $(id).onchange=()=>{if(id==='categoryFilter'){advanced.categories=[];$$('#advancedFilterPanel input[name=category]').forEach(b=>b.checked=false);}applyFilters();};
$('sortProducts').onchange=sortProducts;
$('filterToggle').onclick=()=>filterPanel(!$('advancedFilterPanel').classList.contains('active')); $('closeFilters').onclick=()=>filterPanel(false);
$('applyFilters').onclick=()=>{advanced={categories:$$('#advancedFilterPanel input[name=category]:checked').map(b=>b.value),ready:$('readyToShip').checked,custom:$('customAvailable').checked};if(advanced.categories.length)$('categoryFilter').value='all';applyFilters();filterPanel(false);};
$('resetFilters').onclick=()=>resetFilters(); $('showAllProducts').onclick=()=>resetFilters(); $('resetShop').onclick=()=>resetFilters();
$('wishlistToggle').onclick=()=>{const next=!wishlistOnly;resetFilters();wishlistOnly=next;applyFilters();scrollShop();};
for(const p of products.values()){
  p.card.querySelector('.quick-add-button').onclick=()=>openProduct(p);
  p.card.querySelector('.wishlist-button').onclick=()=>{if(likes.has(p.id))likes.delete(p.id);else likes.add(p.id);write('wishlist',[...likes]);updateLikes();applyFilters();toast(likes.has(p.id)?'Saved to your wishlist!':'Removed from your wishlist.');};
  $$('.colour-swatch',p.card).forEach(b=>b.onclick=()=>selectSwatch(p,b.dataset.colour));selectSwatch(p,p.colours[0]);
}
$('modalQuantityMinus').onclick=()=>{quantity=Math.max(1,quantity-1);updateQuantity();}; $('modalQuantityPlus').onclick=()=>{quantity=Math.min(MAX_QTY,quantity+1);updateQuantity();}; $('modalAddToCart').onclick=addProduct;
$('cartToggle').onclick=()=>{renderCart();showLayer('cartDrawer');}; $('cartOverlay').onclick=()=>closeLayer();
$('continueShopping').onclick=()=>{closeLayer();scrollShop();}; $('continueShoppingFooter').onclick=()=>{closeLayer();scrollShop();};
$('checkoutButton').onclick=()=>{if(cart.length){$('checkoutTotal').textContent=money(total());showLayer('checkoutModal');}};
$('checkoutForm').onsubmit=e=>{e.preventDefault();if(!cart.length||!validateText(e.currentTarget))return;const data=formText(e.currentTarget),id=demoId('LAARON');recordDemo('orders',{id,items:cart.map(i=>({...i,price:products.get(i.id).price})),total:total(),payment:data.paymentMethod,createdAt:new Date().toISOString()});cart=[];saveCart();e.currentTarget.reset();$('successOrderId').textContent=id;showLayer('successModal');if(storageWarning)toast('Demo completed, but browser storage is unavailable.');};
$('customOrderForm').onsubmit=e=>{e.preventDefault();if(!validateText(e.currentTarget))return;const data=formText(e.currentTarget);const id=demoId('CUSTOM');const saved=recordDemo('custom',{id,product:data.product,colour:data.colour,budget:data.budget,createdAt:new Date().toISOString()});e.currentTarget.reset();toast(saved?`Demo request ${id} recorded locally. Not sent.`:'Demo request validated; not saved or sent.');};
// Newsletter demo keeps only an in-memory set, never stores email addresses.
const demoSubscribers=new Set(); $('newsletterForm').onsubmit=e=>{e.preventDefault();if(!validateText(e.currentTarget))return;const email=$('newsletterEmail').value.trim().toLowerCase();if(demoSubscribers.has(email)){toast('Already entered in this demo session.');return;}demoSubscribers.add(email);e.currentTarget.reset();toast('Demo subscription accepted. No email will be sent.');};
$$('a[aria-disabled="true"]').forEach(a=>a.addEventListener('click',e=>{e.preventDefault();toast('Contact details are not configured in this demo.');}));
$('accountButton').onclick=()=>showLayer('accountModal'); $('accountNewsletter').onclick=()=>closeLayer();
for(const id of ['closeCart','closeProductModal','closeCheckout','closeAccount','successClose']) $(id).onclick=()=>closeLayer();
$$('.modal-overlay').forEach(n=>n.addEventListener('click',e=>{if(e.target===n)closeLayer();}));
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(activeLayer)closeLayer();else {searchPanel(false);mobilePanel(false);filterPanel(false);}return;}if(e.key==='Tab'&&activeLayer){const f=focusables($(activeLayer));if(!f.length){e.preventDefault();return;}if(e.shiftKey&&document.activeElement===f[0]){e.preventDefault();f.at(-1).focus();}else if(!e.shiftKey&&document.activeElement===f.at(-1)){e.preventDefault();f[0].focus();}}});
$('backToTop').onclick=()=>window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
function scrollState(){ $('backToTop').classList.toggle('show',window.scrollY>500); } window.addEventListener('scroll',scrollState,{passive:true});scrollState();
$$('img').forEach(protectImage); closeLayer(false); updateLikes();renderCart();applyFilters();
