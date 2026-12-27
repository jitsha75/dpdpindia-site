#!/usr/bin/env python3
"""Collects the public feeds behind the threat map and writes data.json.

Reads published lists only. It never contacts, scans or tests any listed address.
Needs Python 3.9 or later and nothing else. Run: python3 collect.py
If a feed fails, its last good figures are kept and marked as old.
"""
import bisect, collections, csv, datetime as dt, io, ipaddress, json, pathlib, sys, tarfile, time, urllib.request

HERE = pathlib.Path(__file__).parent
OUT = HERE / "data.json"
NOW = dt.datetime.now(dt.timezone.utc).replace(microsecond=0)
PREVIEW = "--preview" in sys.argv
# Keep in step with the times in .github/workflows/threat-map.yml
RUN_HOURS, RUN_MINUTE = (0, 6, 12, 18), 7

VENDOR_HOME = {
 "US": "Microsoft|Cisco|Apple|Adobe|Google|Android|Oracle|Ivanti|Fortinet|Citrix|VMware|VMware Tanzu|SonicWall|Synacor|Palo Alto Networks|Mozilla|Qualcomm|F5|SolarWinds|IBM|Red Hat|Progress|Broadcom|Juniper|NETGEAR|Barracuda Networks|Meta Platforms|Meta|BerriAI|Langflow|Arista|BeyondTrust|ConnectWise|JFrog|Ubiquiti|WatchGuard|Fortra|Accellion|ServiceNow|SmarterTools|CrushFTP|Qlik|Veritas|Kaseya|Elastic|SaltStack|Quantum|Quest|Dell|Versa|MongoDB|Array Networks|Grafana Labs|Commvault|Hitachi Vantara|Hewlett Packard Enterprise (HPE)|Hewlett Packard (HP)|Veeam|GitLab|N-able|Gladinet|Plex|Nagios|Vercel|Ping Identity|Splunk|PTC|Rockwell|Omnissa|Intel|Twilio|Trimble|McAfee|Symantec|Docker|Crestron|Cleo|Aviatrix|MDaemon|Sonatype",
 "CA": "Mitel|Sangoma|Sierra Wireless", "TW": "D-Link|Zyxel|QNAP|QNAP Systems|DrayTek|ASUS|GIGABYTE|Realtek|GeoVision|Synology|MediaTek|Edimax|Digiever|Delta Electronics|TeamT5|NUUO",
 "DE": "SAP|Siemens|Paessler|IGEL|TeamViewer|Zammad GmbH", "KR": "Samsung|LG|Dasan", "JP": "Trend Micro|Soliton Systems K.K|Motex|SKYSEA|Qualitia|North Grid|FXC",
 "AU": "Atlassian|PaperCut|Audinate", "GB": "Arm|Sophos|SimpleHelp|Micro Focus", "IL": "Check Point|SysAid|Unitronics", "CN": "TP-Link|Tenda|Hikvision|Dahua|ZKTeco|Reolink|Kingsoft|Yealink|TVT|Netis|TerraMaster",
 "IN": "Zoho|Srimax", "CZ": "JetBrains|Kentico", "LV": "MikroTik", "FR": "Dassault Systèmes|Schneider Electric", "DK": "Danfoss", "CH": "Acronis", "RU": "TrueConf"}
VENDOR_HOME = {v: c for c, names in VENDOR_HOME.items() for v in names.split("|")}
AI_PRODUCTS = ("langflow", "litellm", "mlflow", "ollama", "ray", "n8n", "ai guardrails and red team", "servicenow ai platform", "vllm", "flowise", "open webui", "comfyui", "gpustack")
# Web address endings that many sites use for reasons other than their country (.io, .me, .tv, .co, .ai) are left out.
CCTLD = {**{t: t.upper() for t in "ru fr in de au br ca se za it be pl nl hu us tr ph pt il ch id sg vn cn jp tw ma rs bg lt dk no fi es mx ar cl kr ua ro gr at cz ie nz my th pk bd lk ng ke eg sa ae ir".split()}, "uk": "GB"}


def get(url, tries=3):
    for n in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "threat-map-collector/1.0"}), timeout=90) as r:
                return r.read()
        except Exception:
            if n == tries - 1:
                raise
            time.sleep(3 * (n + 1))


def periods(dated):
    """Counts for the latest day, 7, 30, 91 and 365 days, each with the same length of time before it."""
    today, res = NOW.date(), {}
    for name, n in (("day", 1), ("week", 7), ("month", 30), ("quarter", 91), ("year", 365)):
        a, b = today - dt.timedelta(days=n), today - dt.timedelta(days=2 * n)
        res[name] = [sum(w for d, w in dated if a < d <= today), sum(w for d, w in dated if b < d <= a)]
    return res


def origins():
    meta = json.loads(get("https://registry.npmjs.org/@ip-location-db/geo-whois-asn-country/latest"))
    with tarfile.open(fileobj=io.BytesIO(get(meta["dist"]["tarball"])), mode="r:gz") as t:
        member = next(m for m in t if m.name.endswith("country-ipv4-num.csv"))
        rows = [(int(a), int(b), c) for a, b, c in csv.reader(io.TextIOWrapper(t.extractfile(member)))]
    starts = [r[0] for r in rows]
    per, strong, total = collections.Counter(), collections.Counter(), 0
    for line in get("https://raw.githubusercontent.com/stamparm/ipsum/master/ipsum.txt").decode().splitlines():
        if not line or line[0] == "#":
            continue
        ip, lists = line.split()
        if int(lists) < 3:
            continue
        total += 1
        n = int(ipaddress.IPv4Address(ip)); i = bisect.bisect_right(starts, n) - 1
        c = rows[i][2] if i >= 0 and rows[i][1] >= n else ""
        if c:
            per[c] += 1
            strong[c] += int(lists) >= 6
    assert total > 1000, "address list is too short"
    return {"total": total, "countries": dict(per.most_common()), "strong": {k: v for k, v in strong.most_common() if v}}


def flaws():
    v = json.loads(get("https://raw.githubusercontent.com/cisagov/kev-data/main/known_exploited_vulnerabilities.json"))["vulnerabilities"]
    assert len(v) > 1500, "flaw list is too short"
    day = lambda x: dt.date.fromisoformat(x["dateAdded"])
    recent = [x for x in v if (NOW.date() - day(x)).days < 365]
    home = collections.Counter(VENDOR_HOME.get(x["vendorProject"], "") for x in recent)
    unmapped = home.pop("", 0)
    short = lambda x: {"d": x["dateAdded"], "id": x["cveID"], "v": x["vendorProject"], "p": x["product"], "r": x["knownRansomwareCampaignUse"] == "Known", "c": VENDOR_HOME.get(x["vendorProject"], "")}
    newest = sorted(v, key=lambda x: x["dateAdded"], reverse=True)
    return {"total": len(v), "ransomware": sum(x["knownRansomwareCampaignUse"] == "Known" for x in v), "year": len(recent), "unmapped": unmapped,
            "countries": dict(home.most_common()), "periods": periods([(day(x), 1) for x in v]), "recent": [short(x) for x in newest[:24]],
            "ai": [short(x) for x in newest if x["product"].lower() in AI_PRODUCTS]}


def ransomware():
    posts = json.loads(get("https://www.ransomlook.io/api/last/30"))
    assert len(posts) > 50, "ransomware list is too short"
    # Only the gang's name and the time are kept. The attacked organisation's name is never stored.
    seen = sorted(((p["discovered"][:16].replace(" ", "T") + "Z", p["group_name"]) for p in posts), reverse=True)
    days = collections.Counter(t[:10] for t, _ in seen)
    span = [(NOW.date() - dt.timedelta(days=i)).isoformat() for i in range(29, -1, -1)]
    dated = [(dt.date.fromisoformat(t[:10]), 1) for t, _ in seen]
    p = periods(dated)
    return {"total": len(seen), "groups": collections.Counter(g for _, g in seen).most_common(8), "groupCount": len({g for _, g in seen}),
            "days": [[d, days[d]] for d in span], "periods": {k: p[k] for k in ("day", "week")}, "recent": seen[:30]}


def leaks():
    b = [x for x in json.loads(get("https://haveibeenpwned.com/api/v3/breaches")) if not x["IsFabricated"] and not x["IsSpamList"]]
    assert len(b) > 500, "leak list is too short"
    day = lambda x: dt.date.fromisoformat(x["AddedDate"][:10])
    where = lambda x: CCTLD.get(x["Domain"].rsplit(".", 1)[-1].lower(), "") if x["Domain"] else ""
    acc, num, unsure = collections.Counter(), collections.Counter(), collections.Counter()
    for x in b:
        if where(x):
            acc[where(x)] += x["PwnCount"]; num[where(x)] += 1
            if not x["IsVerified"]:
                unsure[where(x)] += x["PwnCount"]
    # No leaked site is named: only size, date, country and the kinds of data.
    return {"total": len(b), "accounts": sum(x["PwnCount"] for x in b), "countries": dict(acc.most_common()), "sites": dict(num), "unverified": dict(unsure),
            "monthUnverified": sum(x["PwnCount"] for x in b if not x["IsVerified"] and (NOW.date() - day(x)).days < 30),
            "periods": periods([(day(x), 1) for x in b]), "accountPeriods": periods([(day(x), x["PwnCount"]) for x in b]),
            "recent": [{"d": x["AddedDate"][:10], "n": x["PwnCount"], "c": where(x), "k": x["DataClasses"][:3]} for x in sorted(b, key=lambda x: x["AddedDate"], reverse=True)[:16]]}


def packages():
    since = (NOW - dt.timedelta(days=7)).isoformat()[:19]
    res = {}
    for eco in ("npm", "PyPI"):
        rows = [l.split(",") for l in get(f"https://osv-vulnerabilities.storage.googleapis.com/{eco}/modified_id.csv").decode().split()]
        bad = [t for t, i in rows if i.startswith("MAL-")]
        res[eco] = {"total": len(bad), "week": sum(t[:19] >= since for t in bad)}
    return res


def next_run():
    slots = [NOW.replace(hour=h, minute=RUN_MINUTE, second=0) + dt.timedelta(days=d) for d in (0, 1) for h in RUN_HOURS]
    return next(s for s in slots if s > NOW)


def main():
    old = json.loads(OUT.read_text()) if OUT.exists() else {}
    iso = lambda t: t.strftime("%Y-%m-%dT%H:%M:%SZ")
    data = {"updated": iso(NOW), "next": iso(next_run()), "preview": PREVIEW, "reviewed": json.loads((HERE / "reviewed.json").read_text())}
    failed = []
    for name, job in (("origins", origins), ("flaws", flaws), ("ransomware", ransomware), ("leaks", leaks), ("packages", packages)):
        try:
            data[name] = {**job(), "at": iso(NOW)}
        except Exception as e:
            failed.append(name)
            print(f"{name}: failed, keeping the last good figures ({type(e).__name__}: {e})", file=sys.stderr)
            if name in old:
                data[name] = old[name]
    if any(n not in data for n in ("origins", "flaws", "ransomware", "leaks", "packages")) or len(failed) == 5:
        sys.exit("No complete set of figures. data.json was left as it was.")
    data["failed"] = failed
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
    print("Wrote", OUT.name, OUT.stat().st_size, "bytes. Failed feeds:", failed or "none")


if __name__ == "__main__":
    main()
