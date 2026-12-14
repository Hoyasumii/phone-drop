export function renderPage(token: string): string {
  return /* html */ `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Phone Drop</title>
<style>
  :root { color-scheme: dark; --bg:#0f1115; --card:#181b22; --line:#2a2f3a; --fg:#e8eaf0; --muted:#8b93a7; --accent:#4f8cff; }
  * { box-sizing: border-box; }
  body { margin:0; font:16px/1.4 system-ui,sans-serif; background:var(--bg); color:var(--fg); }
  main { max-width:640px; margin:0 auto; padding:20px 16px 48px; }
  h1 { font-size:20px; margin:0 0 4px; }
  p.sub { margin:0 0 20px; color:var(--muted); font-size:14px; }
  h2 { font-size:14px; text-transform:uppercase; letter-spacing:.06em; color:var(--muted); margin:28px 0 10px; }
  .drop { display:block; border:2px dashed var(--line); border-radius:14px; padding:28px 16px; text-align:center; background:var(--card); cursor:pointer; }
  .drop.over { border-color:var(--accent); }
  .drop strong { display:block; margin-bottom:4px; }
  .drop span { color:var(--muted); font-size:14px; }
  input[type=file] { display:none; }
  ul { list-style:none; margin:0; padding:0; }
  li { background:var(--card); border:1px solid var(--line); border-radius:10px; padding:10px 12px; margin-bottom:8px; }
  li a { color:var(--fg); text-decoration:none; display:flex; justify-content:space-between; gap:12px; }
  li .name { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  li .meta { color:var(--muted); font-size:13px; white-space:nowrap; }
  .bar { height:4px; background:var(--line); border-radius:2px; margin-top:8px; overflow:hidden; }
  .bar > div { height:100%; width:0; background:var(--accent); transition:width .15s; }
  .err { color:#ff7b7b; }
  .empty { color:var(--muted); font-size:14px; }
</style>
</head>
<body>
<main>
  <h1>Phone Drop</h1>
  <p class="sub">Envie arquivos para o Mac ou baixe os que estão na pasta compartilhada.</p>

  <label class="drop" id="drop">
    <strong>Toque para escolher arquivos</strong>
    <span>ou arraste e solte aqui</span>
    <input type="file" id="picker" multiple>
  </label>

  <ul id="uploads"></ul>

  <h2>Arquivos no Mac</h2>
  <ul id="files"></ul>
  <p class="empty" id="empty" hidden>Nenhum arquivo na pasta ainda.</p>
</main>
<script>
(function () {
  var TOKEN = ${JSON.stringify(token)};
  var q = "?t=" + encodeURIComponent(TOKEN);
  var drop = document.getElementById("drop");
  var picker = document.getElementById("picker");
  var uploads = document.getElementById("uploads");
  var filesEl = document.getElementById("files");
  var emptyEl = document.getElementById("empty");

  function fmtSize(n) {
    var units = ["B", "KB", "MB", "GB"];
    var i = 0;
    while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
    return (i === 0 ? n : n.toFixed(1)) + " " + units[i];
  }

  function refresh() {
    fetch("/api/files" + q).then(function (r) { return r.ok ? r.json() : []; }).then(function (files) {
      filesEl.textContent = "";
      emptyEl.hidden = files.length > 0;
      files.forEach(function (f) {
        var li = document.createElement("li");
        var a = document.createElement("a");
        a.href = "/files/" + encodeURIComponent(f.name) + q;
        var name = document.createElement("span");
        name.className = "name";
        name.textContent = f.name;
        var meta = document.createElement("span");
        meta.className = "meta";
        meta.textContent = fmtSize(f.size);
        a.appendChild(name);
        a.appendChild(meta);
        li.appendChild(a);
        filesEl.appendChild(li);
      });
    }).catch(function () {});
  }

  function sendFile(file) {
    var li = document.createElement("li");
    var label = document.createElement("div");
    label.className = "name";
    label.textContent = file.name + " — enviando…";
    var bar = document.createElement("div");
    bar.className = "bar";
    var fill = document.createElement("div");
    bar.appendChild(fill);
    li.appendChild(label);
    li.appendChild(bar);
    uploads.prepend(li);

    var form = new FormData();
    form.append("file", file, file.name);
    var xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/upload" + q);
    xhr.upload.onprogress = function (e) {
      if (e.lengthComputable) fill.style.width = (e.loaded / e.total * 100) + "%";
    };
    xhr.onload = function () {
      if (xhr.status === 200) {
        fill.style.width = "100%";
        label.textContent = file.name + " — enviado ✓";
        refresh();
        setTimeout(function () { li.remove(); }, 4000);
      } else {
        label.textContent = file.name + " — falhou";
        label.className = "name err";
      }
    };
    xhr.onerror = function () {
      label.textContent = file.name + " — erro de conexão";
      label.className = "name err";
    };
    xhr.send(form);
  }

  function handleFiles(list) {
    Array.prototype.forEach.call(list, sendFile);
  }

  picker.addEventListener("change", function () { handleFiles(picker.files); picker.value = ""; });
  ["dragenter", "dragover"].forEach(function (ev) {
    drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("over"); });
  });
  ["dragleave", "drop"].forEach(function (ev) {
    drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove("over"); });
  });
  drop.addEventListener("drop", function (e) { handleFiles(e.dataTransfer.files); });

  refresh();
  setInterval(refresh, 5000);
})();
</script>
</body>
</html>`;
}
