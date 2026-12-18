// Подключение: <div id="recs" data-item="456"></div>
//              <script src="https://<проект>.vercel.app/widget.js" async></script>
(function () {
  var API = new URL(document.currentScript.src).origin;
  var vid = localStorage.getItem("rs_vid");
  if (!vid) { vid = String(Math.floor(Math.random() * 1e12)); localStorage.setItem("rs_vid", vid); }
  var box = document.getElementById("recs");
  if (!box) return;
  var item = box.dataset.item;
  if (item) navigator.sendBeacon(API + "/api/events",
    JSON.stringify({ visitor: vid, item: item, type: "view" }));
  var url = item ? API + "/api/similar?item=" + item : API + "/api/recommendations?visitor=" + vid;
  fetch(url).then(function (r) { return r.json(); }).then(function (d) {
    box.innerHTML = (d.items || []).map(function (x) {
      return '<a class="rs-card" href="/product/' + x.item_id + '">' + x.title + '</a>';
    }).join("");
  }).catch(function () { /* сбой сервиса не ломает страницу магазина */ });
})();
