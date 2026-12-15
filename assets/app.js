/* LucknowCity.in front-end (ported from Blogger theme) */
var LC_PIN='<svg class="lc-pin" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#e85d04" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>';
/* ===== Rating system (works with the Firebase module script above) =====
   Data model in Firestore: collection "ratings", one document per Blogger
   post id, e.g. ratings/1234567890123456789 => { sum: <number>, count: <int> }.
   average = sum / count. Each star click atomically increments both fields
   (increment() needs no prior read, so it's race-safe and cheap). */

/* ---- 1. "Rate Us" widget on the single listing page ---- */
/* ---- Basic profanity / abuse / violence word filter ----
   Blocks a review from ever being submitted if it contains flagged words.
   This runs in the browser, so it stops casual/accidental bad language for
   the vast majority of visitors, but a determined person could still bypass
   it by calling the Firestore API directly. For a bullet-proof, server-side
   version that can't be bypassed at all, see the Cloud Function option. */
var lcBadWords = [
  /* English profanity/abuse */
  'fuck','fucking','motherfucker','bitch','asshole','bastard','slut','whore',
  'idiot','stupid','dumbass','moron',
  /* Hindi/Hinglish profanity (transliterated) */
  'chutiya','madarchod','behenchod','bhosdike','randi','saala kutta','kutte',
  'harami','gandu','chodu','laude','lund','gaand','bhen ki','maa ki',
  /* Violence-related keywords (flags for manual review context too) */
  'kill you','kill him','kill her','maar dunga','maar dalunga','bomb blast',
  'rape','terrorist attack','acid attack','burn down','shoot him','shoot her'
];
function lcNormalizeForFilter(str){
  return (str || '')
    .toLowerCase()
    .replace(/[^a-z\u0900-\u097F\s]/g, ' ')   /* strip punctuation/symbols, keep letters + Devanagari */
    .replace(/(.)\1{2,}/g, '$1$1')            /* collapse "fuuuuck" -> "fuuck" style repeats */
    .replace(/\s+/g, ' ')
    .trim();
}
function lcContainsBadWords(text){
  var normalized = lcNormalizeForFilter(text);
  for(var i=0;i<lcBadWords.length;i++){
    if(normalized.indexOf(lcBadWords[i]) > -1){ return true; }
  }
  return false;
}

function lcEscapeHtml(str){
  var d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}
function lcFormatDate(ts){
  try{
    var d = ts && ts.toDate ? ts.toDate() : new Date();
    return d.toLocaleDateString(undefined, { day:'numeric', month:'short', year:'numeric' });
  }catch(e){ return ''; }
}
function lcRenderReviewItem(r){
  var stars = '';
  for(var s=0;s<5;s++){ stars += "<span class='star-ic" + (s < r.stars ? ' filled' : '') + "'>&#9733;</span>"; }
  var name = r.name ? lcEscapeHtml(r.name) : 'Anonymous';
  var text = r.text ? "<p class='lc-review-text-display'>" + lcEscapeHtml(r.text) + "</p>" : '';
  var dateStr = r._justNow ? 'Just now' : lcFormatDate(r.createdAt);
  return (
    "<div class='lc-review-item'>" +
      "<div class='lc-review-top'>" +
        "<span class='lc-review-name-display'>" + name + "</span>" +
        "<span class='lc-review-stars'>" + stars + "</span>" +
        "<span class='lc-review-date'>" + dateStr + "</span>" +
      "</div>" +
      text +
    "</div>"
  );
}

function lcInitRateWidgets(){
  var widgets = document.querySelectorAll('.lc-rate-widget');
  if(!widgets.length) return;
  if(!window.lcRatings){ window.addEventListener('lcFirebaseReady', lcInitRateWidgets, {once:true}); return; }
  var R = window.lcRatings;

  function highlight(stars, upTo){
    for(var i=0;i<stars.length;i++){
      var v = parseInt(stars[i].getAttribute('data-val'),10);
      if(v <= upTo){ stars[i].classList.add('lc-hover'); } else { stars[i].classList.remove('lc-hover'); }
    }
  }
  function markSelected(stars, val){
    for(var i=0;i<stars.length;i++){
      var v = parseInt(stars[i].getAttribute('data-val'),10);
      if(v <= val){ stars[i].classList.add('lc-selected'); } else { stars[i].classList.remove('lc-selected'); }
    }
  }

  for(var w=0; w<widgets.length; w++){
    (function(widget){
      var postId = widget.getAttribute('data-post-id');
      if(!postId) return;
      var ref = R.doc(R.db, 'ratings', postId);
      var reviewsRef = R.collection(R.db, 'ratings', postId, 'reviews');
      var avgEl = widget.querySelector('.lc-avg-val');
      var countEl = widget.querySelector('.lc-count-val');
      var formEl = widget.querySelector('.lc-rate-form');
      var thanksEl = widget.querySelector('.lc-rate-thanks');
      var stars = widget.querySelectorAll('.lc-star');
      var nameInput = widget.querySelector('.lc-review-name');
      var textInput = widget.querySelector('.lc-review-text');
      var submitBtn = widget.querySelector('.lc-review-submit');
      var listEl = widget.querySelector('.lc-reviews-list');
      var moreBtn = widget.querySelector('.lc-reviews-more');
      /* the compact bar above the post body mirrors the same numbers */
      var summaryBar = document.querySelector('.lc-rate-summary-bar[data-post-id="' + postId + '"]');
      var barAvgEl = summaryBar ? summaryBar.querySelector('.lc-avg-val') : null;
      var barCountEl = summaryBar ? summaryBar.querySelector('.lc-count-val') : null;
      var ratedKey = 'lc_rated_' + postId;
      var selectedVal = 0;
      var PAGE_SIZE = 5;
      var lastDoc = null;

      function refreshAvg(){
        R.getDoc(ref).then(function(snap){
          var avgText, countText;
          if(snap.exists()){
            var d = snap.data();
            var avg = d.count > 0 ? (d.sum / d.count) : 0;
            avgText = avg.toFixed(1);
            countText = String(d.count);
          } else {
            avgText = 'New';
            countText = '0';
          }
          avgEl.textContent = avgText;
          countEl.textContent = countText;
          if(barAvgEl){ barAvgEl.textContent = avgText; }
          if(barCountEl){ barCountEl.textContent = countText; }
        }).catch(function(){ avgEl.textContent = '\u2013'; });
      }
      refreshAvg();

      /* Reviews load 5 at a time, newest first, via "Show more reviews".
         This keeps the page short no matter how many reviews exist, and
         only reads the documents actually being displayed. */
      function loadReviews(append){
        var q = lastDoc
          ? R.query(reviewsRef, R.orderBy('createdAt','desc'), R.startAfter(lastDoc), R.limit(PAGE_SIZE))
          : R.query(reviewsRef, R.orderBy('createdAt','desc'), R.limit(PAGE_SIZE));
        R.getDocs(q).then(function(snap){
          if(snap.empty && !append){
            listEl.innerHTML = "<span class='lc-reviews-empty'>No reviews yet &#8212; be the first to review this listing.</span>";
            moreBtn.hidden = true;
            return;
          }
          var html = '';
          snap.forEach(function(docSnap){ html += lcRenderReviewItem(docSnap.data()); });
          if(append){
            listEl.insertAdjacentHTML('beforeend', html);
          } else {
            listEl.innerHTML = html;
          }
          lastDoc = snap.docs.length ? snap.docs[snap.docs.length - 1] : lastDoc;
          /* a full page back means there are probably more to fetch */
          moreBtn.hidden = snap.docs.length < PAGE_SIZE;
          moreBtn.disabled = false;
          moreBtn.textContent = 'Show more reviews';
        }).catch(function(){
          if(!append){
            listEl.innerHTML = "<span class='lc-reviews-empty'>Couldn&#8217;t load reviews right now.</span>";
          }
          moreBtn.disabled = false;
          moreBtn.textContent = 'Show more reviews';
        });
      }
      loadReviews(false);

      moreBtn.addEventListener('click', function(){
        moreBtn.disabled = true;
        moreBtn.textContent = 'Loading\u2026';
        loadReviews(true);
      });

      if(localStorage.getItem(ratedKey)){
        formEl.style.display = 'none';
        thanksEl.hidden = false;
      }

      for(var s=0; s<stars.length; s++){
        stars[s].addEventListener('mouseenter', function(){
          highlight(stars, parseInt(this.getAttribute('data-val'),10));
        });
        stars[s].addEventListener('click', function(){
          selectedVal = parseInt(this.getAttribute('data-val'),10);
          markSelected(stars, selectedVal);
        });
      }
      widget.querySelector('.lc-star-input').addEventListener('mouseleave', function(){
        highlight(stars, selectedVal);
      });

      submitBtn.addEventListener('click', function(){
        if(localStorage.getItem(ratedKey)) return;
        if(!selectedVal){ alert('Please select a star rating first.'); return; }
        var name = (nameInput.value || '').trim().substring(0,60);
        var text = (textInput.value || '').trim().substring(0,500);
        if(lcContainsBadWords(name) || lcContainsBadWords(text)){
          alert('Your review contains language that isn\'t allowed here. Please edit it and try again.');
          return;
        }
        submitBtn.disabled = true;
        var newReviewRef = R.doc(reviewsRef);
        var batch = R.writeBatch(R.db);
        batch.set(ref, { sum: R.increment(selectedVal), count: R.increment(1) }, { merge:true });
        batch.set(newReviewRef, {
          stars: selectedVal,
          name: name,
          text: text,
          createdAt: R.serverTimestamp()
        });
        batch.commit().then(function(){
          localStorage.setItem(ratedKey, String(selectedVal));
          formEl.style.display = 'none';
          thanksEl.hidden = false;
          refreshAvg();
          /* show the new review immediately without waiting on a re-fetch */
          var emptyMsg = listEl.querySelector('.lc-reviews-empty');
          if(emptyMsg){ listEl.innerHTML = ''; }
          listEl.insertAdjacentHTML('afterbegin', lcRenderReviewItem({
            stars: selectedVal, name: name, text: text, _justNow: true
          }));
        }).catch(function(){
          submitBtn.disabled = false;
          alert('Could not submit your review right now. Please try again in a moment.');
        });
      });
    })(widgets[w]);
  }
}
document.addEventListener('DOMContentLoaded', lcInitRateWidgets);

/* ---- 2. Real ratings on homepage / category listing cards ---- */
function lcFetchRatingsBatch(postIds, callback){
  if(!window.lcRatings || !postIds.length){ callback({}); return; }
  var R = window.lcRatings;
  var result = {};
  var chunks = [];
  for(var i=0;i<postIds.length;i+=10){ chunks.push(postIds.slice(i,i+10)); }
  var remaining = chunks.length;
  if(!remaining){ callback(result); return; }
  for(var c=0;c<chunks.length;c++){
    var q = R.query(R.collection(R.db,'ratings'), R.where(R.documentId(), 'in', chunks[c]));
    R.getDocs(q).then(function(snap){
      snap.forEach(function(docSnap){ result[docSnap.id] = docSnap.data(); });
    }).catch(function(){}).finally(function(){
      remaining--;
      if(remaining === 0){ callback(result); }
    });
  }
}
function lcApplyRealRatings(scopeEl){
  var ratingDivs = scopeEl.querySelectorAll('.rating[data-post-id]');
  if(!ratingDivs.length) return;
  var ids = [];
  for(var i=0;i<ratingDivs.length;i++){ ids.push(ratingDivs[i].getAttribute('data-post-id')); }
  function run(){
    lcFetchRatingsBatch(ids, function(map){
      for(var i=0;i<ratingDivs.length;i++){
        var div = ratingDivs[i];
        var data = map[div.getAttribute('data-post-id')];
        if(data && data.count > 0){
          var avg = data.sum / data.count;
          var filled = Math.round(avg);
          var html = '';
          for(var s=0;s<5;s++){ html += "<span class='star-ic" + (s < filled ? ' filled' : '') + "'>&#9733;</span>"; }
          html += "<span class='rating-count'>(" + data.count + ")</span>";
          div.innerHTML = html;
        }
      }
    });
  }
  if(window.lcRatings){ run(); } else { window.addEventListener('lcFirebaseReady', run, {once:true}); }
}

/* =====================================================================
   LucknowCity.in - directory front-end (Blogger version of index.html)
   Real listings = your Blogger posts (Label = category, a label that
   matches an area name = the area). Ratings/reviews live in Firebase.
   ===================================================================== */

/* ---- settings you can change ---- */
var LC_SHOW_DEMO = false;      /* true: categories that have no real post yet show sample listings. false: hide samples */
var LC_FEED_MAX = 150;        /* how many posts to read from the blog feed (Blogger allows max 150 per request) */
var LC_SLIDER_MAX = 10;       /* max cards per category slider on the homepage */
/* Homepage hero image slider (no arrows, no dots).
   BEST WAY: Blogger > Layout > "Hero Images" > Edit, then paste image links, ONE PER LINE.
       1 link  = one still image;   2 or more links = automatic fading slider.
       To make an image clickable add  |  and a page link:   https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEiZW4CTDDQ9IKZA0-44lQWkiknABBXDL_cKAzoJ5UMePAUBCJNTx8dyoqfdVjAngfdBIO86DLPPFkXMYSIU61Ga5M63nJEwNvilmWMp8ejD2oKM_CoK_wzd6qAka-ILNEA3k_rIAqYbiCMTqpUm-0pK8Fr7r1VO-Y00MVEKo8WaPURvVYr16g6jkxj7M-XD/s1600/Diljit%20Dosanjh_%20Lucknow%20Concert%202026.png | /2026/10/diljit-dosanjh-lucknow-tickets-december.html
   ALSO WORKS: posts with the label  Slider  (one image each), or list images in LC_HERO_SLIDES below.  */
var LC_HERO_SLIDES = [];
var LC_HERO_SECONDS = 4.5;    /* seconds each image stays */

var CATS=[{ic:"🍛",label:"Restaurants"},{ic:"🏥",label:"Hospitals"},{ic:"📚",label:"Schools"},{ic:"🏨",label:"Hotels"},{ic:"💇",label:"Salons"},{ic:"🔧",label:"Home Services"},{ic:"🛍️",label:"Shopping"},{ic:"🏠",label:"Real Estate"},{ic:"🚗",label:"Automobile"},{ic:"🎓",label:"Coaching"},{ic:"⚖️",label:"Legal"},{ic:"💰",label:"Finance"},{ic:"🎉",label:"Events"},{ic:"📍",label:"Places to Visit"},{ic:"☕",label:"Cafe"},{ic:"🩺",label:"Doctors"}];
/* the order the categories appear on the homepage (anything else follows after these) */
var LC_ORDER=["Events","Places to Visit","Hotels","Cafe","Restaurants","Doctors","Hospitals"];
var LC_ALIAS={"cafes":"cafe","café":"cafe","hospital":"hospitals","doctor":"doctors","restaurant":"restaurants","hotel":"hotels","event":"events","place to visit":"places to visit","places":"places to visit"};
/* icons for extra labels you may use on posts */
var LC_ICONS={"Doctors":"🩺","Places to Visit":"📍","Electricians":"⚡","Plumbers":"🚿","Packers and Movers":"🚚","Wedding":"💍","Gyms":"🏋️","Beauty Spa":"💆","Home Decor":"🛋️","Pet Shops":"🐶","Contractors":"🛠️","Rent & Hire":"🚗","PG/Hostels":"🛏️","Education":"🎓"};

var AREAS=["Hazratganj","Gomti Nagar","Aliganj","Indira Nagar","Mahanagar","Chowk","Aminabad","Alambagh","Rajajipuram","Vikas Nagar","Sitapur Road","Faizabad Road","Kanpur Road","Jankipuram","Chinhat","Telibagh","Vrindavan Yojana","Sushant Golf City","Kursi Road","Munshi Pulia","Nishatganj","Hussainganj","Lalbagh","Narhi","Kapoorthala","Sector C","Sector D","Kalyanpur","Bakshi Ka Talab","Sarojini Nagar","Gomti Nagar Ext.","Sultanpur Road","Raebareli Road","Hardoi Road","Cantt","Charbagh","Naka","Butler Palace","Patrakarpuram","Ashiyana"];

var POP_AREAS=[
  {ic:"🏛️",n:"Hazratganj",c:"240+ businesses"},
  {ic:"🌳",n:"Gomti Nagar",c:"310+ businesses"},
  {ic:"🏘️",n:"Aliganj",c:"180+ businesses"},
  {ic:"🎓",n:"Mahanagar",c:"150+ businesses"},
  {ic:"🛍️",n:"Aminabad",c:"290+ businesses"},
  {ic:"🏥",n:"Indira Nagar",c:"200+ businesses"},
  {ic:"🍽️",n:"Chowk",c:"175+ businesses"},
  {ic:"🏗️",n:"Alambagh",c:"130+ businesses"}
];

var LC_DEMO=[];

/* ---------- small helpers ---------- */
function $(id){return document.getElementById(id);}
function lcEsc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');}
function lcStrip(h){var d=document.createElement('div');d.innerHTML=h||'';return (d.textContent||'').replace(/\s+/g,' ').trim();}
function lcSlug(s){return String(s).toLowerCase().replace(/['’]/g,'').replace(/&/g,'and').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');}
function lcId(s){return String(s).replace(/[^A-Za-z0-9]/g,'');}
function lcWhenFirebase(cb){if(window.lcRatings){cb();}else{window.addEventListener('lcFirebaseReady',cb,{once:true});}}
function toast(m){var el=$('toastEl');if(!el)return;el.textContent=m;el.classList.add('show');setTimeout(function(){el.classList.remove('show');},2400);}
function lcIsHome(){return !!$('catSections');}

/* ---------- data: real posts + optional sample listings ---------- */
var BIZ=[], lcReal=[], lcReady=false, lcWait=[];
var activeArea='', lcSearching=false;
function lcOnReady(cb){if(lcReady){cb();}else{lcWait.push(cb);}}
function lcCanon(label){var l=String(label).toLowerCase();if(LC_ALIAS[l]){l=LC_ALIAS[l];}for(var i=0;i<CATS.length;i++){if(CATS[i].label.toLowerCase()===l)return CATS[i].label;}return null;}
function lcAreaOf(label){var l=String(label).toLowerCase();for(var i=0;i<AREAS.length;i++){if(AREAS[i].toLowerCase()===l)return AREAS[i];}return null;}
function lcCatIcon(label){for(var i=0;i<CATS.length;i++){if(CATS[i].label===label)return CATS[i].ic;}return '⭐';}


/* ---------- event helpers: date + free / paid ---------- */
var LC_MON='(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)\\b';
var LC_DATE_RES=[
  new RegExp('\\b\\d{1,2}(?:st|nd|rd|th)?(?:\\s*[-\u2013]\\s*\\d{1,2}(?:st|nd|rd|th)?)?\\s+'+LC_MON+'\\.?(?:,?\\s*\\d{4})?','i'),
  new RegExp('\\b'+LC_MON+'\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:\\s*[-\u2013]\\s*\\d{1,2}(?:st|nd|rd|th)?)?(?:,?\\s*\\d{4})?','i'),
  /\b\d{4}-\d{2}-\d{2}\b/,
  /\b\d{1,2}[\/.]\d{1,2}[\/.]\d{2,4}\b/
];
var LC_MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function lcFindDate(text){
  var t=text||'',k=t.search(/\b(?:event\s*)?date\b\s*[:\-\u2013]?/i),segs=k>-1?[t.slice(k),t]:[t];
  for(var s=0;s<segs.length;s++){
    for(var r=0;r<LC_DATE_RES.length;r++){
      var m=segs[s].match(LC_DATE_RES[r]);
      if(m){
        var d=m[0].replace(/\s+/g,' ').replace(/[,.]+$/,'').trim();
        var iso=d.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if(iso){d=parseInt(iso[3],10)+' '+LC_MONTHS[parseInt(iso[2],10)-1]+' '+iso[1];}
        return d;
      }
    }
  }
  return '';
}

function lcBigImg(u){return u?u.replace(/\/s72-c\//,'/s1200/').replace(/\/w72-h72-p-k-no-nu\//,'/s1200/'):null;}
var lcSlidePosts=[];
function lcCompose(list){
  lcReal=[];lcSlidePosts=[];
  for(var i=0;i<list.length;i++){
    var l=list[i];
    if(!lcCanon(l.cat)){CATS.push({ic:l.icon||LC_ICONS[l.cat]||'⭐',label:l.cat});}
    var cat=lcCanon(l.cat)||l.cat,ev=(cat==='Events');
    lcReal.push({key:l.slug,e:lcCatIcon(cat),img:l.image||null,cat:cat,name:l.title,area:l.area||'Lucknow',open:l.open!==false,
      r:0,rc:0,tags:(l.tags||[]).slice(0,3),ph:(l.phone||'').replace(/[^\d+]/g,''),about:l.about||'',url:'/listing/'+l.slug+'/',
      big:l.image||null,reviews:[],real:true,fb:false,ev:ev,free:!!l.free,date:l.date||'',book:l.book_url||''});
    if(l.slider&&l.image){lcSlidePosts.push({img:l.image,link:'/listing/'+l.slug+'/',alt:l.title});}
  }
  BIZ=lcReal.slice();
}
function lcLoadFeed(done){
  fetch('/listings.json').then(function(r){return r.json();}).then(done).catch(function(){done([]);});
}

function lcFind(key){for(var i=0;i<BIZ.length;i++){if(BIZ[i].key===key)return BIZ[i];}return null;}
function lcSortedCats(){
  var has={},used={},out=[],a=[],b=[],c,o;
  for(var i=0;i<lcReal.length;i++){has[lcReal[i].cat]=1;}
  for(o=0;o<LC_ORDER.length;o++){
    for(c=0;c<CATS.length;c++){if(CATS[c].label===LC_ORDER[o]&&!used[CATS[c].label]){out.push(CATS[c]);used[CATS[c].label]=1;}}
  }
  for(c=0;c<CATS.length;c++){
    if(used[CATS[c].label])continue;
    if(has[CATS[c].label]){a.push(CATS[c]);}else{b.push(CATS[c]);}
  }
  return out.concat(a,b);
}
function lcVisible(){
  var out=[];var cs=lcSortedCats();
  for(var c=0;c<cs.length;c++){
    var n=0;
    for(var i=0;i<BIZ.length;i++){if(BIZ[i].cat===cs[c].label&&n<LC_SLIDER_MAX){out.push(BIZ[i]);n++;}}
  }
  return out;
}

/* ---------- live ratings from Firebase ---------- */
function lcLoadRatings(list,done){
  list=list.filter(function(b){return !b.demo&&!b.ev;});
  if(!list.length){done(false);return;}
  lcWhenFirebase(function(){
    var keys=[];for(var i=0;i<list.length;i++){keys.push(list[i].key);}
    lcFetchRatingsBatch(keys,function(map){
      var changed=false;
      for(var j=0;j<list.length;j++){
        var b=list[j],d=map[b.key];
        if(d&&d.count>0){
          var r=Math.round((d.sum/d.count)*10)/10;
          if(b.r!==r||b.rc!==d.count){b.r=r;b.rc=d.count;b.fb=true;changed=true;}
        }
      }
      done(changed);
    });
  });
}

/* ---------- cards ---------- */
function lcStarsInner(b){
  var fs=Math.round(b.r||0),sts='';
  for(var i=1;i<=5;i++){sts+='<span class="star '+(i<=fs?'on':'')+'" onclick="event.stopPropagation();openRat(\''+b.key+'\')">★</span>';}
  var rate=b.r>0?'<span class="bcard-rnum">'+b.r+'</span><span class="bcard-rcnt">('+Number(b.rc).toLocaleString()+')</span>':'<span class="bcard-rcnt" style="font-weight:600">New</span>';
  return '<div style="display:flex;gap:1px">'+sts+'</div>'+rate;
}
/* update only the star blocks of cards already on the page (no re-render, so scrolling is never interrupted) */
function lcPatchRatings(){
  for(var i=0;i<BIZ.length;i++){
    var b=BIZ[i];if(!b.fb)continue;
    var els=document.querySelectorAll('.bcard[data-k="'+b.key+'"] .bcard-stars');
    for(var k=0;k<els.length;k++){els[k].innerHTML=lcStarsInner(b);}
  }
}
var LC_CAL='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>';
function lcBookBtn(b,cls){
  if(b.free){return '<button type="button" class="'+cls[0]+'" onclick="event.stopPropagation();openDet(\''+b.key+'\')">Free</button>';}
  var href=b.book||b.url||'';
  if(href){return '<a class="'+cls[1]+'" href="'+lcEsc(href)+'"'+(b.book?' target="_blank" rel="noopener sponsored"':'')+' onclick="event.stopPropagation()">Book Ticket</a>';}
  return '<button type="button" class="'+cls[1]+'" onclick="event.stopPropagation();openDet(\''+b.key+'\')">Book Ticket</button>';
}
function buildCard(b){
  var thumb=b.img?'<img src="'+lcEsc(b.img)+'" loading="lazy" decoding="async" alt="'+lcEsc(b.name)+'" onerror="this.style.display=\'none\'" style="width:100%;height:100%;object-fit:cover">':b.e;
  var tags='';for(var t=0;t<(b.tags||[]).length;t++){tags+='<span class="btag">'+lcEsc(b.tags[t])+'</span>';}
  var call=b.ev?lcBookBtn(b,['btn-free','btn-book']):(b.ph?'<a class="btn-call" href="tel:'+lcEsc(b.ph)+'" onclick="event.stopPropagation()">📞 Call</a>':'<span class="btn-call off" style="text-align:center">📞 Call</span>');
  var map='<a class="btn-map" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(b.name+' '+b.area+' Lucknow')+'" onclick="event.stopPropagation()">🗺 Map</a>';
  return '<div class="bcard" data-k="'+b.key+'" onclick="openDet(\''+b.key+'\')">'+
    '<div class="bcard-thumb">'+thumb+'<span class="'+(b.open?'badge-open':'badge-closed')+'">'+(b.open?'Open':'Closed')+'</span></div>'+
    '<div class="bcard-body"><div class="bcard-cat">'+lcEsc(b.cat)+'</div>'+
    '<div class="bcard-name">'+lcEsc(b.name)+'</div>'+
    '<div class="bcard-area">'+LC_PIN+' '+lcEsc(b.area)+'</div>'+
    (b.ev?'<div class="bcard-date">'+LC_CAL+'<span>'+lcEsc(b.date||'Date coming soon')+'</span></div>':'<div class="bcard-stars">'+lcStarsInner(b)+'</div>')+
    (tags?'<div class="bcard-tags">'+tags+'</div>':'')+
    '<div class="bcard-actions" onclick="event.stopPropagation()">'+call+map+
    '<button class="btn-save'+(lcIsSaved(b.key)?' saved':'')+'" id="sv'+b.key+'" onclick="toggleSave(\''+b.key+'\')">'+(lcIsSaved(b.key)?'❤️':'🤍')+'</button></div></div></div>';
}
function scrollSl(id,d){var el=$(id);if(el)el.scrollBy({left:d*254,behavior:'smooth'});}

function lcSection(c,items,title,link){
  var sid='sl'+lcId(c.label);
  return '<div class="cat-sec" id="sec'+lcId(c.label)+'"><div class="cat-sec-head"><div class="cat-sec-title"><div class="cat-sec-icon">'+c.ic+'</div>'+lcEsc(title)+'</div>'+link+'</div>'+
    '<div class="slider-wrap"><button class="sarr prv" onclick="scrollSl(\''+sid+'\',-1)">&#8249;</button>'+
    '<div class="slider" id="'+sid+'">'+items.map(buildCard).join('')+'</div>'+
    '<button class="sarr nxt" onclick="scrollSl(\''+sid+'\',1)">&#8250;</button></div></div>';
}
function buildSections(){
  var wrap=$('catSections');if(!wrap)return;
  var html='',cs=lcSortedCats();
  for(var c=0;c<cs.length;c++){
    var items=[];
    for(var i=0;i<BIZ.length;i++){if(BIZ[i].cat===cs[c].label)items.push(BIZ[i]);}
    if(!items.length)continue;
    html+=lcSection(cs[c],items.slice(0,LC_SLIDER_MAX),cs[c].label,'<a class="see-all" href="/category/'+lcSlug(cs[c].label)+'/">All '+lcEsc(cs[c].label)+' &#8594;</a>');
  }
  wrap.innerHTML=html||'<div class="empty-state">No listings yet. Publish a post and give it a category label (for example Hotels).</div>';
}

/* ---------- hero, sidebar ---------- */
var lcHeroBuilt=false,lcHeroTimer=null;
/* image links pasted in  Layout > Hero Images  (one per line;  optional click link after a | sign) */
function lcGadgetSlides(){
  var el=$('heroImgSrc'),out=[];if(!el)return out;
  var html=el.innerHTML.replace(/<br\s*\/?>/gi,'\n').replace(/<\/(p|div|li)>/gi,'\n').replace(/<[^>]+>/g,' ');
  var ta=document.createElement('textarea');ta.innerHTML=html;
  var lines=ta.value.split(/\n+/);
  for(var i=0;i<lines.length;i++){
    var line=lines[i],bar=line.indexOf('|'),head=bar>-1?line.slice(0,bar):line;
    var urls=head.match(/https?:\/\/[^\s"'<>]+/g)||[];
    if(!urls.length)continue;
    if(bar>-1){
      var link=line.slice(bar+1).trim();
      if(!/^(https?:\/\/|\/)/i.test(link)){link='';}
      out.push({img:urls[0],link:link,alt:'Lucknow'});
    }else{
      for(var u=0;u<urls.length;u++){out.push({img:urls[u],link:'',alt:'Lucknow'});}
    }
  }
  return out;
}
function lcHeroSlides(){
  var out=lcGadgetSlides(),i;
  if(!out.length){out=lcSlidePosts.slice();}
  if(!out.length){for(i=0;i<LC_HERO_SLIDES.length;i++){if(LC_HERO_SLIDES[i]&&LC_HERO_SLIDES[i].img){out.push(LC_HERO_SLIDES[i]);}}}
  if(!out.length){
    var seen={};
    for(i=0;i<lcReal.length&&out.length<6;i++){
      var b=lcReal[i];
      if(b.big&&!seen[b.cat]){seen[b.cat]=1;out.push({img:b.big,link:b.url,alt:b.name});}
    }
  }
  if(!out.length){
    for(i=0;i<LC_DEMO.length&&out.length<5;i++){
      if(LC_DEMO[i].img&&!LC_DEMO[i].ev&&i%4===0){out.push({img:LC_DEMO[i].img.replace(/w=\d+&q=\d+/,'w=1200&q=75'),link:'',alt:LC_DEMO[i].name});}
    }
  }
  return out;
}
function buildHero(){
  var box=$('heroCards');
  if(!box||lcHeroBuilt)return;
  var sl=lcHeroSlides();
  if(!sl.length){box.style.display='none';return;}
  lcHeroBuilt=true;
  var h='<div class="hs-slider">';
  for(var i=0;i<sl.length;i++){
    var inner='<img alt="'+lcEsc(sl[i].alt||'Lucknow')+'" decoding="async"'+(i===0?' src="'+lcEsc(sl[i].img)+'" fetchpriority="high"':' data-src="'+lcEsc(sl[i].img)+'"')+'/>';
    h+=sl[i].link?'<a class="hs-slide'+(i===0?' on':'')+'" href="'+lcEsc(sl[i].link)+'">'+inner+'</a>':'<div class="hs-slide'+(i===0?' on':'')+'">'+inner+'</div>';
  }
  box.innerHTML=h+'</div>';
  var els=box.querySelectorAll('.hs-slide'),cur=0;
  function load(k){var im=els[k].querySelector('img');if(im&&!im.getAttribute('src')){im.onerror=function(){els[k].setAttribute('data-bad','1');};im.src=im.getAttribute('data-src');}}
  function show(k){
    for(var n=0;n<els.length;n++){els[n].classList.toggle('on',n===k);}
    cur=k;
    load((k+1)%els.length);
  }
  if(els.length<2)return;
  load(1);
  if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  if(lcHeroTimer){clearInterval(lcHeroTimer);}
  lcHeroTimer=setInterval(function(){
    if(document.hidden)return;
    var r=box.getBoundingClientRect();if(r.bottom<0||r.top>window.innerHeight)return;
    var nx=cur;for(var t=0;t<els.length;t++){nx=(nx+1)%els.length;if(!els[nx].getAttribute('data-bad'))break;}
    show(nx);
  },Math.max(2,LC_HERO_SECONDS)*1000);
}
function buildSidebar(){
  var sc=$('sbCats');
  if(sc){
    var h='',cats=lcSortedCats();
    for(var c=0;c<cats.length;c++){
      var n=0;for(var i=0;i<BIZ.length;i++){if(BIZ[i].cat===cats[c].label)n++;}
      if(!n)continue;
      h+='<div class="qnav-item" onclick="jumpTo(\''+encodeURIComponent(cats[c].label)+'\')"><div class="qn-left"><div class="qn-ic">'+cats[c].ic+'</div><span class="qn-name">'+lcEsc(cats[c].label)+'</span></div><span class="qn-ct">'+n+'</span></div>';
    }
    sc.innerHTML=h;
  }
  var tr=$('sbTopRated');
  if(tr){
    var top=BIZ.filter(function(b){return b.r>0&&!b.ev;}).sort(function(a,b){return b.r-a.r;}).slice(0,5);
    tr.parentNode.style.display=top.length?'':'none';
    tr.innerHTML=top.map(function(b,i){
      return '<div class="tr-item" onclick="openDet(\''+b.key+'\')"><span class="tr-rank">#'+(i+1)+'</span><div class="tr-emo">'+(b.img?'<img src="'+lcEsc(b.img)+'" alt="" onerror="this.style.display=\'none\'">':b.e)+'</div><div class="tr-info"><div class="tr-name">'+lcEsc(b.name)+'</div><div class="tr-meta">'+lcEsc(b.area)+' · <span class="tr-star">★'+b.r+'</span></div></div></div>';
    }).join('');
  }
}
function jumpTo(label){
  label=decodeURIComponent(label);
  var el=$('sec'+lcId(label));
  if(el&&lcIsHome()){el.scrollIntoView({behavior:'smooth',block:'start'});}
  else{window.location.href='/category/'+lcSlug(decodeURIComponent(label))+'/';}
}
function lcSearchPage(){
  var box=$('searchResults');if(!box)return;
  var q=(new URLSearchParams(location.search).get('q')||'').toLowerCase().trim();
  var inp=$('searchInput2');if(inp)inp.value=q;
  var res=q?BIZ.filter(function(b){return lcMatch(b,q);}):[];
  $('searchTitle').textContent=q?('Results for "'+q+'" ('+res.length+')'):'Search';
  box.innerHTML=res.length?'<div class="bgrid">'+res.map(buildCard).join('')+'</div>':'<div class="empty-state">'+(q?'No listings found. Try a different word.':'Type something to search.')+'</div>';
}
function lcCategoryPage(){
  var box=$('catList');if(!box)return;
  var cat=box.getAttribute('data-cat');
  var res=BIZ.filter(function(b){return b.cat===cat;});
  /* page is already server-rendered for Google; JS only refreshes ratings */
}
function lcRenderAll(){
  lcSearchPage();
  if(lcIsHome()&&!activeArea&&!lcSearching){buildSections();}
  buildHero();buildSidebar();
}

/* ---------- area chips / popular areas ---------- */
function buildAreaUI(){
  var wrap=$('areaChips'),bar=document.querySelector('.areas-bar');
  if(wrap&&bar){
    for(var i=0;i<AREAS.length;i++){
      (function(a,idx){
        var el=document.createElement('button');
        el.className='achip'+(idx===0?' active':'');el.textContent=a;
        el.onclick=function(){
          var chips=document.querySelectorAll('.achip');
          for(var k=0;k<chips.length;k++)chips[k].classList.remove('active');
          el.classList.add('active');filterByArea(a);
        };
        wrap.appendChild(el);
      })(AREAS[i],i);
    }
    var isDown=false,startX,scrollL;
    bar.addEventListener('mousedown',function(e){isDown=true;startX=e.pageX-bar.offsetLeft;scrollL=bar.scrollLeft;bar.style.cursor='grabbing';});
    bar.addEventListener('mouseleave',function(){isDown=false;bar.style.cursor='grab';});
    bar.addEventListener('mouseup',function(){isDown=false;bar.style.cursor='grab';});
    bar.addEventListener('mousemove',function(e){if(!isDown)return;e.preventDefault();var x=e.pageX-bar.offsetLeft;bar.scrollLeft=scrollL-(x-startX);});
  }
  var ag=$('areaGrid');
  if(ag){
    ag.innerHTML=POP_AREAS.map(function(a){
      return '<div class="acard" onclick="goArea(\''+a.n.replace(/'/g,"\\'")+'\')"><div class="acard-icon">'+a.ic+'</div><div class="acard-name">'+lcEsc(a.n)+'</div><div class="acard-cnt">'+lcEsc(a.c)+'</div></div>';
    }).join('');
  }
}
function lcAreaHref(name){for(var i=0;i<POP_AREAS.length;i++){if(POP_AREAS[i].n===name&&POP_AREAS[i].href)return POP_AREAS[i].href;}return '';}
function goArea(name){
  var href=lcAreaHref(name);
  if(href){window.location.href=href;return;}
  if(lcIsHome()){filterByArea(name);window.scrollTo({top:0,behavior:'smooth'});}
  else{window.location.href='/search/?q='+encodeURIComponent(name);}
}
function filterByArea(area){
  var wrap=$('catSections');if(!wrap)return;
  activeArea=area;lcSearching=false;
  var filtered=BIZ.filter(function(b){return b.area===area;});
  var html='<div style="background:#fff5f0;border:1.5px solid #fddccc;border-radius:12px;padding:12px 16px;margin-bottom:20px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px">'+
    '<div style="font-size:.88rem;color:#333">'+LC_PIN+' Showing <b style="color:#e85d04">'+filtered.length+' listing'+(filtered.length!==1?'s':'')+'</b> in <b style="color:#e85d04">'+lcEsc(area)+'</b></div>'+
    '<button onclick="clearAreaFilter()" style="background:#e85d04;color:#fff;border:none;padding:6px 14px;border-radius:7px;font-size:.76rem;font-weight:700;cursor:pointer">✕ Show All Areas</button></div>';
  if(!filtered.length){
    html+='<div style="text-align:center;padding:50px 20px;color:#aaa"><div style="font-size:2.5rem;margin-bottom:10px">🔍</div><div style="font-weight:600;color:#333;margin-bottom:4px">No listings in '+lcEsc(area)+' yet</div><div style="font-size:.84rem">Try a nearby area or <a href="#" style="color:#e85d04" onclick="clearAreaFilter();return false">view all listings</a></div></div>';
  }else{
    var cs=lcSortedCats();
    for(var c=0;c<cs.length;c++){
      var items=filtered.filter(function(b){return b.cat===cs[c].label;});
      if(!items.length)continue;
      html+=lcSection(cs[c],items,cs[c].label+' in '+area,'<span style="font-size:.76rem;color:#aaa">'+items.length+' listing'+(items.length!==1?'s':'')+'</span>');
    }
  }
  wrap.innerHTML=html;
}
function clearAreaFilter(){
  activeArea='';lcSearching=false;
  var chips=document.querySelectorAll('.achip');
  for(var i=0;i<chips.length;i++){chips[i].classList.toggle('active',i===0);}
  buildSections();
}

/* ---------- search ---------- */
function lcMatch(b,q){
  var hay=(b.name+' '+b.cat+' '+b.area+' '+(b.tags||[]).join(' ')+' '+(b.about||'')).toLowerCase();
  var parts=q.split(/\s+/);
  for(var i=0;i<parts.length;i++){if(parts[i]&&hay.indexOf(parts[i])===-1)return false;}
  return true;
}
function doSearch(){
  var inp=$('searchInput');if(!inp)return;
  var q=inp.value.toLowerCase().trim();
  hideSuggest();
  if(!q){lcSearching=false;activeArea='';buildSections();return;}
  var res=BIZ.filter(function(b){return lcMatch(b,q);});
  if(!res.length){toast('No results found');return;}
  lcSearching=true;
  $('catSections').innerHTML='<div class="cat-sec"><div class="cat-sec-head"><div class="cat-sec-title"><div class="cat-sec-icon">🔍</div>Results ('+res.length+')</div>'+
    '<a class="see-all" href="#" onclick="lcClearSearch();return false">Clear ✕</a></div><div class="bgrid">'+res.map(buildCard).join('')+'</div></div>';
  var m=$('mainCol');if(m&&m.scrollIntoView){m.scrollIntoView({behavior:'smooth',block:'start'});}
}
function lcClearSearch(){var i=$('searchInput');if(i)i.value='';lcSearching=false;buildSections();}
function search(q){
  var inp=$('searchInput');
  if(inp&&lcIsHome()){inp.value=q;doSearch();window.scrollTo({top:0,behavior:'smooth'});}
  else{window.location.href='/search/?q='+encodeURIComponent(q);}
}
function hideSuggest(){var s=$('hsSuggest');if(s){s.classList.remove('on');}}
function lcInitSearch(){
  var inp=$('searchInput'),box=$('hsSuggest');
  if(!inp||!box)return;
  inp.addEventListener('keydown',function(e){if(e.key==='Enter'){doSearch();}});
  inp.addEventListener('input',function(){
    var q=this.value.toLowerCase().trim();
    if(q.length<2){box.classList.remove('on');box.innerHTML='';return;}
    if(!lcReady){box.innerHTML='<div class="hs-empty">Loading…</div>';box.classList.add('on');return;}
    var res=BIZ.filter(function(b){return lcMatch(b,q);}).slice(0,6);
    if(!res.length){box.innerHTML='<div class="hs-empty">No results for “'+lcEsc(q)+'”</div>';box.classList.add('on');return;}
    box.innerHTML=res.map(function(b){
      return '<div class="hs-row" onmousedown="lcPick(\''+b.key+'\')"><span class="hs-name">'+lcEsc(b.name)+'</span><span class="hs-meta">'+lcEsc(b.cat)+' · '+lcEsc(b.area)+'</span></div>';
    }).join('')+'<div class="hs-all" onmousedown="doSearch()">See all results &#8594;</div>';
    box.classList.add('on');
  });
  inp.addEventListener('focus',function(){if(this.value.trim().length>=2&&box.innerHTML){box.classList.add('on');}});
  document.addEventListener('click',function(e){if(e.target!==inp&&!box.contains(e.target)){box.classList.remove('on');}});
}
function lcPick(key){
  hideSuggest();
  var b=lcFind(key);if(!b)return;
  if(b.url){window.location.href=b.url;}else{openDet(key);}
}

/* ---------- saved (heart) ---------- */
function lcSavedList(){try{return JSON.parse(localStorage.getItem('lc_saved')||'[]');}catch(e){return [];}}
function lcIsSaved(key){return lcSavedList().indexOf(key)>-1;}
function toggleSave(key){
  var list=lcSavedList(),i=list.indexOf(key),b=$('sv'+key);
  if(i>-1){list.splice(i,1);}else{list.push(key);}
  try{localStorage.setItem('lc_saved',JSON.stringify(list));}catch(e){}
  if(b){var s=i===-1;b.classList.toggle('saved',s);b.textContent=s?'❤️':'🤍';}
  toast(i===-1?'Saved!':'Removed');
}

/* ---------- detail popup ---------- */
function openDet(key){
  var b=lcFind(key);if(!b)return;
  var fs=Math.round(b.r||0),stars='';
  for(var i=1;i<=5;i++){stars+='<span style="font-size:1.1rem;color:'+(i<=fs?'#f59e0b':'#e8e8e8')+'">★</span>';}
  var about=b.about||'';if(about.length>160)about=about.substring(0,160)+'...';
  var tagChips='';for(var t=0;t<(b.tags||[]).length;t++){tagChips+='<span class="dchip">'+lcEsc(b.tags[t])+'</span>';}
  var call=b.ev?lcBookBtn(b,['da-call','da-call']):(b.ph?'<a class="da-call" href="tel:'+lcEsc(b.ph)+'" style="text-decoration:none">📞 Call</a>':'<span class="da-call" style="opacity:.45">📞 Call</span>');
  var evChips=b.ev?('<span class="dchip">📅 '+lcEsc(b.date||'Date coming soon')+'</span><span class="dchip '+(b.free?'oc':'')+'">'+(b.free?'Free Entry':'Ticketed')+'</span>'):'';
  $('detBody').innerHTML=
    (b.img?'<div class="det-img"><img src="'+lcEsc(b.img)+'" alt="" onerror="this.parentElement.style.display=\'none\'"></div>':'')+
    '<div class="det-row"><div class="det-emo">'+(b.img?'<img src="'+lcEsc(b.img)+'" alt="" onerror="this.style.display=\'none\'">':b.e)+'</div>'+
    '<div><div class="det-cat">'+lcEsc(b.cat)+'</div><div class="det-name">'+lcEsc(b.name)+'</div><div class="det-loc">'+LC_PIN+' '+lcEsc(b.area)+', Lucknow</div></div></div>'+
    '<div class="det-chips">'+(b.ev?evChips:'<span class="dchip '+(b.open?'oc':'cc')+'">'+(b.open?'Open Now':'Closed')+'</span>')+
    (b.ev?'':b.r>0?'<span class="dchip">★ '+b.r+' Rating</span><span class="dchip">'+Number(b.rc).toLocaleString()+' Ratings</span>':'<span class="dchip" style="background:#fff5f0;color:#e85d04;border-color:#fddccc">🆕 New Listing</span>')+tagChips+'</div>'+
    (about?'<div class="det-about">'+lcEsc(about)+'</div>':'')+
    (b.ev?'':b.r>0?'<div class="det-rating-row">'+stars+'<span style="font-size:.82rem;font-weight:700;margin-left:4px">'+b.r+'</span></div>':'<div style="font-size:.78rem;color:#aaa;margin-bottom:12px">⭐ Be the first to rate this place!</div>')+
    '<div class="det-actions">'+call+
    '<a class="da-map" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(b.name+' '+b.area+' Lucknow')+'" style="text-decoration:none">🗺 Map</a>'+
    (b.ev?'':'<button class="da-rate" onclick="closeDet();openRat(\''+b.key+'\')">⭐ Rate</button>')+
    (b.url?'<a class="da-more" href="'+lcEsc(b.url)+'">📄 More Detail</a>':'')+'</div>';
  $('detOv').classList.add('open');
}
function closeDet(){$('detOv').classList.remove('open');}

/* ---------- rating popup (saved in Firebase) ---------- */
var curKey=null,chosen=0;
var SL={1:'Poor',2:'Fair',3:'Good',4:'Very Good',5:'Excellent!'};
function openRat(key){
  var b=lcFind(key);if(!b)return;
  if(b.demo){toast('This is a sample listing. Real listings (your published posts) can be rated.');return;}
  curKey=key;chosen=0;
  $('revCnt').textContent=b.rc||0;
  swTab('rate');
  if(localStorage.getItem('lc_rated_'+key)){
    $('pRate').innerHTML='<div class="suc-wrap"><div class="suc-ico">🌟</div><div class="suc-title">You already rated this place</div><div class="suc-sub">Thank you! See what others say in the Reviews tab.</div></div>';
  }else{
    var st='';for(var i=1;i<=5;i++){st+='<span class="bstar" id="bs'+i+'" onclick="pickStar('+i+')" onmouseenter="hovStar('+i+')" onmouseleave="unhovStar()">★</span>';}
    $('pRate').innerHTML='<div style="font-size:.95rem;font-weight:700;margin-bottom:3px">'+lcEsc(b.name)+'</div>'+
      '<div style="font-size:.74rem;color:#aaa;margin-bottom:16px">'+LC_PIN+' '+lcEsc(b.area)+', Lucknow</div>'+
      '<div class="big-stars">'+st+'</div><div class="star-lbl" id="starLbl"></div>'+
      '<textarea class="rev-ta" id="revTxt" maxlength="500" placeholder="Tell others what you liked (optional)..."></textarea>'+
      '<input class="name-in" id="revName" maxlength="60" placeholder="Your name (optional)"/>'+
      '<button class="sub-btn" id="subBtn" onclick="submitRat()" disabled>Select a star to continue</button>';
  }
  loadRevPanel(b);
  $('ratOv').classList.add('open');
}
function hovStar(n){if(chosen>0)return;for(var i=1;i<=5;i++){$('bs'+i).classList.toggle('hov',i<=n);}$('starLbl').textContent=SL[n];}
function unhovStar(){if(chosen>0)return;for(var i=1;i<=5;i++){$('bs'+i).classList.remove('hov');}$('starLbl').textContent='';}
function pickStar(n){
  chosen=n;
  for(var i=1;i<=5;i++){var el=$('bs'+i);el.classList.toggle('on',i<=n);el.classList.remove('hov');}
  $('starLbl').textContent=SL[n];
  var btn=$('subBtn');btn.disabled=false;btn.textContent='Submit Rating';
}
function submitRat(){
  var b=lcFind(curKey);if(!b||!chosen)return;
  var txt=$('revTxt').value.trim().substring(0,500),name=$('revName').value.trim().substring(0,60);
  if(lcContainsBadWords(name)||lcContainsBadWords(txt)){toast('Please remove inappropriate language and try again');return;}
  if(!window.lcRatings){toast('Please try again in a moment');return;}
  var R=window.lcRatings,btn=$('subBtn');btn.disabled=true;btn.textContent='Submitting…';
  var ref=R.doc(R.db,'ratings',b.key),rref=R.doc(R.collection(R.db,'ratings',b.key,'reviews'));
  var batch=R.writeBatch(R.db),stars=chosen;
  batch.set(ref,{sum:R.increment(stars),count:R.increment(1)},{merge:true});
  batch.set(rref,{stars:stars,name:name,text:txt,createdAt:R.serverTimestamp()});
  batch.commit().then(function(){
    try{localStorage.setItem('lc_rated_'+b.key,String(stars));}catch(e){}
    var prevSum=b.fb?b.r*b.rc:0,prevCount=b.fb?b.rc:0;
    b.rc=prevCount+1;b.r=Math.round(((prevSum+stars)/b.rc)*10)/10;b.fb=true;
    $('pRate').innerHTML='<div class="suc-wrap"><div class="suc-ico">🌟</div><div class="suc-title">Thank you for your review!</div><div class="suc-sub">Your rating helps the Lucknow community.</div><button class="sub-btn" style="max-width:200px;margin:14px auto 0;display:block" onclick="closeRat()">Done</button></div>';
    $('revCnt').textContent=b.rc;
    loadRevPanel(b,{stars:stars,name:name,text:txt,_now:true});
    lcPatchRatings();buildHero();buildSidebar();
  }).catch(function(){btn.disabled=false;btn.textContent='Submit Rating';toast('Could not submit right now. Please try again.');});
}
function lcFmtDate(ts){try{var d=ts&&ts.toDate?ts.toDate():new Date();return d.toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'});}catch(e){return '';}}
function loadRevPanel(b,justAdded){
  var el=$('pRevs');
  el.innerHTML='<div class="rev-empty">Loading reviews…</div>';
  var done=false;
  function render(fb){
    if(done)return;done=true;
    var all=[];
    if(justAdded){all.push({name:justAdded.name||'Anonymous',s:justAdded.stars,t:justAdded.text||SL[justAdded.stars]+'!',d:'Just now'});}
    for(var i=0;i<fb.length;i++){all.push(fb[i]);}
    var st='';for(var s=1;s<=5;s++){st+='<span style="font-size:.85rem;color:'+(s<=Math.round(b.r||0)?'#f59e0b':'#e8e8e8')+'">★</span>';}
    var stat=(b.demo?(b.reviews||[]):[]);
    for(var k=0;k<stat.length;k++){all.push({name:stat[k].name,s:stat[k].s,t:stat[k].t,d:stat[k].d});}
    el.innerHTML='<div class="rev-summary"><div><div class="rs-big">'+(b.r>0?b.r:'–')+'</div><div style="display:flex;gap:1px;margin-top:3px">'+st+'</div><div class="rs-total">'+Number(b.rc||0).toLocaleString()+' ratings</div></div></div>'+
      (all.length?all.map(function(rv){
        var rs='';for(var q=1;q<=5;q++){rs+='<span class="ris '+(q<=rv.s?'on':'')+'">★</span>';}
        return '<div class="rev-item"><div class="ri-top"><span class="ri-name">'+lcEsc(rv.name||'Anonymous')+'</span><span class="ri-date">'+lcEsc(rv.d)+'</span></div><div class="ri-stars">'+rs+'</div>'+(rv.t?'<div class="ri-text">'+lcEsc(rv.t)+'</div>':'')+'</div>';
      }).join(''):'<div class="rev-empty">No reviews yet. Be the first to review this place.</div>')+
      '<div style="padding:10px 0;text-align:center"><button class="da-rate" style="width:100%;border-radius:9px;padding:10px" onclick="swTab(\'rate\')">+ Write a Review</button></div>';
  }
  var timer=setTimeout(function(){render([]);},4500);
  lcWhenFirebase(function(){
    var R=window.lcRatings;
    var q=R.query(R.collection(R.db,'ratings',b.key,'reviews'),R.orderBy('createdAt','desc'),R.limit(10));
    R.getDocs(q).then(function(snap){
      clearTimeout(timer);
      var fb=[];
      snap.forEach(function(d){var x=d.data();if(justAdded&&x.name===justAdded.name&&x.text===justAdded.text&&x.stars===justAdded.stars)return;fb.push({name:x.name,s:x.stars,t:x.text,d:lcFmtDate(x.createdAt)});});
      render(fb);
    }).catch(function(){clearTimeout(timer);render([]);});
  });
}
function swTab(t){
  $('pRate').style.display=t==='rate'?'':'none';
  $('pRevs').style.display=t==='revs'?'':'none';
  $('ptRate').classList.toggle('on',t==='rate');
  $('ptRevs').classList.toggle('on',t==='revs');
}
function closeRat(){$('ratOv').classList.remove('open');}

/* ---------- "List your business" form (saved to Firebase, you read it in the console) ---------- */
function openListBiz(){$('listOv').classList.add('open');$('listForm').style.display='';$('listOk').style.display='none';}
function closeList(){$('listOv').classList.remove('open');}
function submitBiz(){
  var n=$('fi-name').value.trim(),p=$('fi-phone').value.trim();
  if(!n||!p){toast('Please fill Name and Phone');return;}
  var last=0;try{last=parseInt(localStorage.getItem('lc_biz_sent')||'0',10);}catch(e){}
  if(Date.now()-last<60000){toast('Please wait a minute before sending another request');return;}
  if(!window.lcRatings){toast('Please try again in a moment');return;}
  var R=window.lcRatings;
  var data={name:n.substring(0,100),cat:($('fi-cat').value||'').trim().substring(0,60),area:($('fi-area').value||'').trim().substring(0,60),phone:p.substring(0,20),img:($('fi-img').value||'').trim().substring(0,300),createdAt:R.serverTimestamp()};
  R.setDoc(R.doc(R.collection(R.db,'listingRequests')),data).then(function(){
    try{localStorage.setItem('lc_biz_sent',String(Date.now()));}catch(e){}
    $('listForm').style.display='none';$('listOk').style.display='';
  }).catch(function(){toast('Could not send right now. Please try again.');});
}

/* ---------- live weather (Open-Meteo, no key needed) ---------- */
function lcWeather(){
  var t=$('wTemp');if(!t)return;
  function clock(){var n=new Date(),h=n.getHours(),m=String(n.getMinutes()).padStart(2,'0');$('wTime').textContent=(h%12||12)+':'+m+' '+(h>=12?'PM':'AM');}
  clock();setInterval(clock,30000);
  var map=function(c){
    if(c===0)return['☀️','Clear Sky'];if(c===1)return['🌤️','Mostly Sunny'];if(c===2)return['⛅','Partly Cloudy'];if(c===3)return['☁️','Overcast'];
    if(c===45||c===48)return['🌫️','Foggy'];if(c>=51&&c<=57)return['🌦️','Drizzle'];if(c>=61&&c<=67)return['🌧️','Rain'];
    if(c>=71&&c<=77)return['❄️','Snow'];if(c>=80&&c<=82)return['🌧️','Showers'];if(c>=95)return['🌩️','Thunderstorm'];return['⛅','Partly Cloudy'];
  };
  try{
    fetch('https://api.open-meteo.com/v1/forecast?latitude=26.8467&longitude=80.9462&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&timezone=Asia%2FKolkata')
    .then(function(r){return r.json();}).then(function(d){
      var c=d&&d.current;if(!c)return;
      var w=map(c.weather_code);
      $('wTemp').textContent=Math.round(c.temperature_2m)+'°C';
      $('wIcon').textContent=w[0];
      $('wDesc').textContent=w[1]+' · Feels like '+Math.round(c.apparent_temperature)+'°C';
      $('wHum').textContent=Math.round(c.relative_humidity_2m)+'%';
      $('wWind').textContent=Math.round(c.wind_speed_10m)+'km/h';
    }).catch(function(){});
  }catch(e){}
}

/* ---------- ratings on server-rendered cards (label / search pages) ---------- */
function lcDecorateServerCards(){
  var cards=document.querySelectorAll('.bcard[data-key]');
  if(!cards.length)return;
  var keys=[];
  for(var i=0;i<cards.length;i++){
    var ce=cards[i].querySelector('.bcard-cat'),isEv=ce&&ce.textContent.trim().toLowerCase()==='events';
    if(isEv){var rb=cards[i].querySelector('.lc-srv-rating');if(rb){rb.style.display='none';}cards[i].setAttribute('data-ev','1');}
    else{keys.push(cards[i].getAttribute('data-key'));}
  }
  if(!keys.length)return;
  lcWhenFirebase(function(){
    lcFetchRatingsBatch(keys,function(map){
      for(var j=0;j<cards.length;j++){
        var d=map[cards[j].getAttribute('data-key')];
        var box=cards[j].querySelector('.lc-srv-rating');
        if(!d||!d.count||!box)continue;
        var avg=Math.round((d.sum/d.count)*10)/10,f=Math.round(avg),h='<div style="display:flex;gap:1px">';
        for(var s=1;s<=5;s++){h+='<span class="star '+(s<=f?'on':'')+'">★</span>';}
        box.innerHTML=h+'</div><span class="bcard-rnum">'+avg+'</span><span class="bcard-rcnt">('+d.count+')</span>';
      }
    });
  });
}

/* ---------- mobile menu ---------- */
function lcToggleMenu(force){
  var m=$('navMenu'),b=$('navBurger');if(!m||!b)return;
  var open=(typeof force==='boolean')?force:!m.classList.contains('open');
  m.classList.toggle('open',open);b.classList.toggle('open',open);
  b.setAttribute('aria-expanded',open?'true':'false');
  b.setAttribute('aria-label',open?'Close menu':'Open menu');
}
document.addEventListener('click',function(e){
  var m=$('navMenu');if(!m||!m.classList.contains('open'))return;
  if(e.target.closest&&(e.target.closest('#navBurger')))return;
  if(!m.contains(e.target)||(e.target.tagName==='A')){lcToggleMenu(false);}
});
document.addEventListener('keydown',function(e){if(e.key==='Escape'){lcToggleMenu(false);}});
window.addEventListener('resize',function(){if(window.innerWidth>860){lcToggleMenu(false);}});

/* ---------- start ---------- */
document.addEventListener('DOMContentLoaded',function(){
  var y=$('lcYear');if(y){y.textContent=new Date().getFullYear();}
  lcWeather();
  buildAreaUI();
  lcInitSearch();
  lcDecorateServerCards();
  lcLoadFeed(function(entries){
    lcCompose(entries);
    lcReady=true;
    lcRenderAll();
    var w=lcWait;lcWait=[];for(var i=0;i<w.length;i++){w[i]();}
    if(lcIsHome()){
      lcLoadRatings(lcVisible(),function(changed){if(changed){lcPatchRatings();buildHero();buildSidebar();}});
    }
  });
});


/* remove leftover old-theme widgets from the page completely */
(function(){
  var ids=['HTML3','HTML4','HTML6','HTML7','Label1'];
  function clean(){for(var i=0;i<ids.length;i++){var el=document.getElementById(ids[i]);if(el&&el.parentNode){el.parentNode.removeChild(el);}}}
  if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',clean);}else{clean();}
})();

/* ===== Photo pop-up slider for hotel / listing posts =====
   Any image with class cp-zoom inside an element with class cp-post opens in a
   full-screen slider (arrows, swipe, keyboard, thumbnails). */
(function(){
  var X='<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18M6 6l12 12"/></svg>';
  var L='<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>';
  var R='<svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>';
  function init(){
    var root=document.querySelector('.cp-post');
    if(!root||root.getAttribute('data-cp-ready'))return;
    var imgs=[].slice.call(root.querySelectorAll('img.cp-zoom'));
    if(!imgs.length)return;
    root.setAttribute('data-cp-ready','1');
    var n=imgs.length,idx=0,prevOverflow='';
    var lb=document.createElement('div');
    lb.className='cp-lb';lb.setAttribute('role','dialog');lb.setAttribute('aria-modal','true');lb.setAttribute('aria-label','Photo gallery');
    lb.innerHTML='<button class="cp-lb-close" type="button" aria-label="Close">'+X+'</button>'+
      '<div class="cp-lb-count"></div>'+
      '<button class="cp-lb-nav cp-lb-prev" type="button" aria-label="Previous photo">'+L+'</button>'+
      '<div class="cp-lb-stage"><img class="cp-lb-img" alt="" draggable="false"/></div>'+
      '<button class="cp-lb-nav cp-lb-next" type="button" aria-label="Next photo">'+R+'</button>'+
      '<div class="cp-lb-strip"></div>';
    document.body.appendChild(lb);
    var big=lb.querySelector('.cp-lb-img'),count=lb.querySelector('.cp-lb-count'),strip=lb.querySelector('.cp-lb-strip');
    var ths=[];
    for(var i=0;i<n;i++){
      (function(i){
        var b=document.createElement('button');b.type='button';b.className='cp-lb-th';b.setAttribute('aria-label','Photo '+(i+1));
        var t=document.createElement('img');t.src=imgs[i].currentSrc||imgs[i].src;t.alt='';b.appendChild(t);
        b.addEventListener('click',function(){show(i);});
        strip.appendChild(b);ths.push(b);
      })(i);
    }
    if(n<2){lb.querySelector('.cp-lb-prev').style.display='none';lb.querySelector('.cp-lb-next').style.display='none';strip.style.display='none';}
    function full(i){var im=imgs[i];return im.getAttribute('data-full')||im.currentSrc||im.src;}
    function show(i){
      idx=(i+n)%n;
      big.style.opacity='.35';
      big.onload=function(){big.style.opacity='1';};
      big.onerror=function(){big.style.opacity='1';};
      big.src=full(idx);
      big.alt=imgs[idx].alt||'';
      count.textContent=(idx+1)+' / '+n;
      for(var k=0;k<ths.length;k++){ths[k].className='cp-lb-th'+(k===idx?' on':'');}
      var th=ths[idx];strip.scrollLeft=th.offsetLeft-(strip.clientWidth/2)+(th.offsetWidth/2);
      if(n>1){(new Image()).src=full((idx+1)%n);(new Image()).src=full((idx-1+n)%n);}
    }
    function open(i){
      show(i);lb.classList.add('open');
      prevOverflow=document.body.style.overflow;document.body.style.overflow='hidden';
      document.addEventListener('keydown',onKey);
      lb.querySelector('.cp-lb-close').focus();
    }
    function close(){
      lb.classList.remove('open');
      document.body.style.overflow=prevOverflow;
      document.removeEventListener('keydown',onKey);
    }
    function onKey(e){
      if(e.key==='Escape'){close();}
      else if(e.key==='ArrowRight'){show(idx+1);}
      else if(e.key==='ArrowLeft'){show(idx-1);}
    }
    root.addEventListener('click',function(e){
      var t=e.target.closest?e.target.closest('.cp-open, img.cp-zoom'):null;
      if(!t)return;
      e.preventDefault();
      var d=t.getAttribute('data-index'),i;
      if(d!==null){i=parseInt(d,10);}
      else{var im=(t.tagName==='IMG')?t:t.querySelector('img.cp-zoom');i=imgs.indexOf(im);}
      open(i<0||isNaN(i)?0:i);
    });
    lb.querySelector('.cp-lb-close').addEventListener('click',close);
    lb.querySelector('.cp-lb-prev').addEventListener('click',function(){show(idx-1);});
    lb.querySelector('.cp-lb-next').addEventListener('click',function(){show(idx+1);});
    lb.addEventListener('click',function(e){
      if(e.target===lb||e.target.className==='cp-lb-stage'){close();}
    });
    var sx=0,sy=0;
    lb.addEventListener('touchstart',function(e){var t=e.changedTouches[0];sx=t.clientX;sy=t.clientY;},{passive:true});
    lb.addEventListener('touchend',function(e){
      var t=e.changedTouches[0],dx=t.clientX-sx,dy=t.clientY-sy;
      if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.3){show(dx<0?idx+1:idx-1);}
    },{passive:true});
  }
  if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',init);}else{init();}
})();


/* ===== Events: Interested / Not interested (counts saved in Firebase, choice remembered in the browser) ===== */
(function(){
  var box=document.querySelector('.ev-vote'); if(!box) return;
  var slug=box.getAttribute('data-post-id'), key='lc_ev_'+slug, btns=box.querySelectorAll('.ev-btn'), counts={i:null,n:null};
  function mine(){try{return localStorage.getItem(key)||'';}catch(e){return '';}}
  function save(v){try{if(v){localStorage.setItem(key,v);}else{localStorage.removeItem(key);}}catch(e){}}
  function field(x){return x==='i'?'interested':'notInterested';}
  function paint(){var m=mine();for(var k=0;k<btns.length;k++){var v=btns[k].getAttribute('data-v');if(m===v){btns[k].classList.add('on');}else{btns[k].classList.remove('on');}
    var n=btns[k].querySelector('.ev-n');if(n){n.textContent=(counts[v]==null?'':counts[v]);}}}
  function whenFb(cb){if(window.lcRatings){cb();}else{window.addEventListener('lcFirebaseReady',cb,{once:true});}}
  whenFb(function(){var R=window.lcRatings;R.getDoc(R.doc(R.db,'eventVotes',slug)).then(function(s){var d=s.exists()?s.data():{};counts.i=Math.max(0,d.interested||0);counts.n=Math.max(0,d.notInterested||0);paint();}).catch(function(){paint();});});
  for(var q=0;q<btns.length;q++){(function(b){b.addEventListener('click',function(){
    var v=b.getAttribute('data-v'),prev=mine(),next=(prev===v?'':v),delta={};
    if(prev){delta[field(prev)]=-1;} if(next){delta[field(next)]=(delta[field(next)]||0)+1;}
    save(next);
    if(counts.i!=null){if(prev){counts[prev]=Math.max(0,counts[prev]-1);} if(next){counts[next]+=1;}}
    paint();
    whenFb(function(){var R=window.lcRatings,data={};Object.keys(delta).forEach(function(k){data[k]=R.increment(delta[k]);});R.setDoc(R.doc(R.db,'eventVotes',slug),data,{merge:true}).catch(function(){});});
  });})(btns[q]);}
  paint();
})();
