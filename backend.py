from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import sqlite3, time, requests, socket, ssl, dns.resolver, json
from urllib.parse import urlparse, urljoin
from bs4 import BeautifulSoup
import uvicorn

app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

def init_db():
    conn = sqlite3.connect("monitor.db")
    c = conn.cursor()
    c.execute('''CREATE TABLE IF NOT EXISTS monitors (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, url TEXT UNIQUE)''')
    c.execute('''CREATE TABLE IF NOT EXISTS checks (id INTEGER PRIMARY KEY AUTOINCREMENT, monitor_id INTEGER, status_code INTEGER, response_ms INTEGER, success INTEGER, checked_at INTEGER)''')
    conn.commit()
    conn.close()

init_db()

class MonitorCreate(BaseModel):
    name: str
    url: str

@app.get("/api/monitors")
def get_monitors():
    conn = sqlite3.connect("monitor.db"); conn.row_factory = sqlite3.Row; c = conn.cursor()
    c.execute("SELECT * FROM monitors"); monitors = [dict(row) for row in c.fetchall()]
    for m in monitors:
        c.execute("SELECT * FROM checks WHERE monitor_id = ? ORDER BY checked_at DESC LIMIT 30", (m['id'],))
        checks = [dict(row) for row in c.fetchall()]
        m['lastCheck'] = checks[0] if checks else None
        m['recent'] = checks[::-1]
    conn.close(); return monitors

@app.post("/api/monitors")
def add_monitor(monitor: MonitorCreate):
    conn = sqlite3.connect("monitor.db"); c = conn.cursor()
    try:
        c.execute("INSERT INTO monitors (name, url) VALUES (?, ?)", (monitor.name, monitor.url)); conn.commit()
        return {"status": "success"}
    except sqlite3.IntegrityError: raise HTTPException(status_code=400, detail="URL already monitored")
    finally: conn.close()

@app.delete("/api/monitors/{id}")
def delete_monitor(id: int):
    conn = sqlite3.connect("monitor.db"); c = conn.cursor()
    c.execute("DELETE FROM monitors WHERE id = ?", (id,)); c.execute("DELETE FROM checks WHERE monitor_id = ?", (id,))
    conn.commit(); conn.close(); return {"status": "deleted"}

@app.post("/api/monitors/{id}/check")
def run_check(id: int):
    conn = sqlite3.connect("monitor.db"); c = conn.cursor()
    c.execute("SELECT url FROM monitors WHERE id = ?", (id,)); row = c.fetchone()
    if not row: raise HTTPException(status_code=404, detail="Not found")
    url = row[0]; start = time.time()
    try:
        r = requests.get(url, timeout=10); ms = int((time.time() - start) * 1000)
        success = 1 if r.status_code == 200 else 0
        c.execute("INSERT INTO checks (monitor_id, status_code, response_ms, success, checked_at) VALUES (?, ?, ?, ?, ?)", (id, r.status_code, ms, success, int(time.time())))
        conn.commit(); return {"status": "ok", "ms": ms}
    except Exception as e:
        c.execute("INSERT INTO checks (monitor_id, status_code, response_ms, success, checked_at) VALUES (?, ?, ?, ?, ?)", (id, 0, 0, 0, int(time.time())))
        conn.commit(); return {"status": "error", "error": str(e)}
    finally: conn.close()

# --- Tools ---
@app.get("/api/tools/speed")
def speed_test(url: str):
    if not url.startswith('http'): url = 'https://' + url
    parsed = urlparse(url); host = parsed.netloc
    timings = {"dns": 0, "tcp": 0, "tls": 0, "ttfb": 0, "download": 0}
    try:
        t0 = time.time(); ip = socket.gethostbyname(host); timings["dns"] = int((time.time() - t0) * 1000)
        t1 = time.time(); port = 443 if parsed.scheme == 'https' else 80; sock = socket.create_connection((ip, port), timeout=5); timings["tcp"] = int((time.time() - t1) * 1000)
        if parsed.scheme == 'https':
            t2 = time.time(); context = ssl.create_default_context(); ssock = context.wrap_socket(sock, server_hostname=host); timings["tls"] = int((time.time() - t2) * 1000); ssock.close()
        else: sock.close()
        t3 = time.time(); r = requests.get(url, timeout=10); timings["ttfb"] = int((time.time() - t3) * 1000) - 10; timings["download"] = int((time.time() - t3) * 1000)
        
        soup = BeautifulSoup(r.text, 'html.parser')
        resources = {
            "scripts": len(soup.find_all('script', src=True)),
            "styles": len(soup.find_all('link', rel='stylesheet')),
            "images": len(soup.find_all('img')),
            "size": round(len(r.content) / 1024, 2)
        }
        return {"timings": timings, "resources": resources}
    except Exception as e: raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/tools/insights")
def insights(url: str):
    if not url.startswith('http'): url = 'https://' + url
    try:
        start = time.time()
        r = requests.get(url, timeout=10)
        load_time = int((time.time() - start) * 1000)
        soup = BeautifulSoup(r.text, 'html.parser')
        size_kb = len(r.content) / 1024
        
        perf = 100
        if load_time > 1000: perf -= 20
        if load_time > 2500: perf -= 30
        if size_kb > 1000: perf -= 20
        if size_kb > 3000: perf -= 30
        
        acc = 100
        if not soup.find('html') or not soup.find('html').get('lang'): acc -= 20
        imgs = soup.find_all('img')
        missing_alt = sum(1 for img in imgs if not img.get('alt'))
        if len(imgs) > 0: acc -= min(50, (missing_alt / len(imgs)) * 50)
        
        bp = 100
        if not url.startswith('https'): bp -= 40
        if 'strict-transport-security' not in r.headers: bp -= 30
        if 'content-security-policy' not in r.headers: bp -= 30
        
        seo = 100
        if not soup.title: seo -= 25
        if not soup.find('meta', attrs={'name': 'description'}): seo -= 25
        if not soup.find('h1'): seo -= 25
        if not soup.find('link', rel='canonical'): seo -= 25
        
        scores = {"performance": max(0, perf), "accessibility": max(0, int(acc)), "best_practices": max(0, bp), "seo": max(0, seo)}
        details = {"load_time": load_time, "size_kb": round(size_kb, 2), "has_hsts": 'strict-transport-security' in r.headers, "has_csp": 'content-security-policy' in r.headers, "has_title": bool(soup.title), "has_desc": bool(soup.find('meta', attrs={'name': 'description'}))}
        return {"scores": scores, "details": details}
    except Exception as e: raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/tools/code-check")
def code_check(url: str):
    if not url.startswith('http'): url = 'https://' + url
    try:
        r = requests.get(url, timeout=10); soup = BeautifulSoup(r.text, 'html.parser'); issues = []
        if '<!DOCTYPE html>' not in r.text.upper(): issues.append("Missing <!DOCTYPE html> declaration.")
        
        # Check for duplicate IDs
        ids = [tag.get('id') for tag in soup.find_all(id=True)]
        duplicates = set([x for x in ids if ids.count(x) > 1])
        if duplicates: issues.append(f"Duplicate IDs found: {', '.join(duplicates)}")
        
        # Deprecated tags
        deprecated = ['font', 'center', 'marquee', 'blink', 'big', 'strike']
        for tag in deprecated:
            if soup.find(tag): issues.append(f"Deprecated tag <{tag}> used.")
            
        return {"issues": issues}
    except Exception as e: raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/tools/broken-links")
def broken_links(url: str):
    if not url.startswith('http'): url = 'https://' + url
    try:
        r = requests.get(url, timeout=10); soup = BeautifulSoup(r.text, 'html.parser')
        links = []
        for a in soup.find_all('a', href=True):
            href = urljoin(url, a['href'])
            if href.startswith('http'):
                links.append(href)
        
        links = list(set(links))[:15] # Limit 15 checks for speed
        results = []
        for link in links:
            try:
                resp = requests.head(link, timeout=3, allow_redirects=True)
                if resp.status_code >= 400: results.append({"url": link, "status": resp.status_code})
            except:
                results.append({"url": link, "status": 500})
        return {"broken": results}
    except Exception as e: raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/tools/schema")
def schema_validator(url: str):
    if not url.startswith('http'): url = 'https://' + url
    try:
        r = requests.get(url, timeout=10); soup = BeautifulSoup(r.text, 'html.parser')
        scripts = soup.find_all('script', type='application/ld+json')
        results = []
        for s in scripts:
            try: results.append({"valid": True, "data": json.loads(s.string)})
            except: results.append({"valid": False, "error": "Invalid JSON-LD syntax"})
        return {"found": len(results), "schemas": results}
    except Exception as e: raise HTTPException(status_code=500, detail=str(e))

app.mount("/", StaticFiles(directory="frontend/dist", html=True), name="static")
if __name__ == "__main__": uvicorn.run(app, host="0.0.0.0", port=8000)
