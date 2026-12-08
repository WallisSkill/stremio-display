use std::io::{Read, Seek, SeekFrom};
use std::time::Duration;

const HEAD_BYTES: u64 = 65_536;
const HEADER_BYTES: u64 = 16;
const MAX_TRACKS_BYTES: u64 = 1 << 20;
const MAX_CUES_BYTES: u64 = 16 << 20;
const TIMEOUT: Duration = Duration::from_secs(25);
const MIN_SHOWN_MS: i64 = 200;
const MIN_TRACK_CUES: usize = 50;
const MAX_SAME_DURATION: f64 = 0.5;

const EBML: u64 = 0x1A45DFA3;
const SEGMENT: u64 = 0x18538067;
const SEEK_HEAD: u64 = 0x114D9B74;
const SEEK: u64 = 0x4DBB;
const SEEK_ID: u64 = 0x53AB;
const SEEK_POS: u64 = 0x53AC;
const INFO: u64 = 0x1549A966;
const TIMESTAMP_SCALE: u64 = 0x2AD7B1;
const TRACKS: u64 = 0x1654AE6B;
const TRACK_ENTRY: u64 = 0xAE;
const TRACK_NUMBER: u64 = 0xD7;
const TRACK_TYPE: u64 = 0x83;
const CODEC_ID: u64 = 0x86;
const LANGUAGE: u64 = 0x22B59C;
const LANGUAGE_BCP47: u64 = 0x22B59D;
const NAME: u64 = 0x536E;
const FLAG_FORCED: u64 = 0x55AA;
const CUES: u64 = 0x1C53BB6B;
const CUE_POINT: u64 = 0xBB;
const CUE_TIME: u64 = 0xB3;
const CUE_TRACK_POSITIONS: u64 = 0xB7;
const CUE_TRACK: u64 = 0xF7;
const CUE_DURATION: u64 = 0xB2;
const CLUSTER: u64 = 0x1F43B675;
const SUBTITLE_TYPE: u64 = 17;

#[derive(Debug, Default, Clone)]
pub struct SubTrack {
    pub number: u64,
    pub lang: String,
    pub name: String,
    pub codec: String,
    pub forced: bool,
    pub cues: Vec<(i64, Option<i64>)>,
}

struct El {
    id: u64,
    data: usize,
    size: Option<usize>,
}

fn vint(b: &[u8], i: usize, marker: bool) -> Option<(u64, usize, usize)> {
    let first = *b.get(i)?;
    let len = first.leading_zeros() as usize + 1;
    if len > 8 || i + len > b.len() {
        return None;
    }
    let mut v = if marker { first as u64 } else { (first as u64) & (0xFF >> len) };
    for k in 1..len {
        v = (v << 8) | b[i + k] as u64;
    }
    Some((v, i + len, len))
}

fn header(b: &[u8], at: usize) -> Option<El> {
    let (id, j, _) = vint(b, at, true)?;
    let (size, data, len) = vint(b, j, false)?;
    let unknown = size == (1u64 << (7 * len)) - 1;
    Some(El { id, data, size: (!unknown).then_some(size as usize) })
}

fn children(b: &[u8], from: usize, to: usize) -> Vec<El> {
    let mut out = Vec::new();
    let mut i = from;
    while i < to.min(b.len()) {
        let Some(e) = header(b, i) else { break };
        let Some(size) = e.size else {
            out.push(e);
            break;
        };
        i = e.data + size;
        out.push(e);
    }
    out
}

fn body<'a>(b: &'a [u8], e: &El) -> &'a [u8] {
    let end = e.size.map_or(b.len(), |s| (e.data + s).min(b.len()));
    &b[e.data.min(end)..end]
}

fn uint(b: &[u8]) -> u64 {
    b.iter().take(8).fold(0, |v, x| (v << 8) | *x as u64)
}

fn text(b: &[u8]) -> String {
    String::from_utf8_lossy(b).trim_end_matches('\0').to_string()
}

enum Source<'a> {
    Http(&'a reqwest::Client, &'a str, &'a [String]),
    File(std::path::PathBuf),
}

impl Source<'_> {
    async fn read(&self, start: u64, len: u64) -> Result<Vec<u8>, String> {
        match self {
            Source::Http(http, url, headers) => {
                let mut req = http.get(*url).timeout(TIMEOUT).header(reqwest::header::RANGE, format!("bytes={start}-{}", start + len - 1));
                for h in headers.iter() {
                    if let Some((k, v)) = h.split_once(':') {
                        req = req.header(k.trim(), v.trim());
                    }
                }
                let mut resp = req.send().await.map_err(|e| e.to_string())?;
                if start > 0 && resp.status() != reqwest::StatusCode::PARTIAL_CONTENT {
                    return Err(format!("no range support: {}", resp.status()));
                }
                if !resp.status().is_success() {
                    return Err(resp.status().to_string());
                }
                let mut out = Vec::with_capacity(len as usize);
                while let Some(chunk) = resp.chunk().await.map_err(|e| e.to_string())? {
                    out.extend_from_slice(&chunk);
                    if out.len() as u64 >= len {
                        out.truncate(len as usize);
                        break;
                    }
                }
                Ok(out)
            }
            Source::File(path) => {
                let mut f = std::fs::File::open(path).map_err(|e| e.to_string())?;
                f.seek(SeekFrom::Start(start)).map_err(|e| e.to_string())?;
                let mut out = Vec::new();
                f.take(len).read_to_end(&mut out).map_err(|e| e.to_string())?;
                Ok(out)
            }
        }
    }

    async fn element(&self, at: u64, want: u64, limit: u64) -> Result<(u64, Vec<u8>), String> {
        let first = self.read(at, HEADER_BYTES).await?;
        let e = header(&first, 0).ok_or("bad element")?;
        let size = e.size.ok_or("element of unknown size")? as u64;
        if e.id != want {
            return Err(format!("expected {want:x}, found {:x}", e.id));
        }
        if size > limit {
            return Err("element too large".into());
        }
        let data = self.read(at + e.data as u64, size).await?;
        Ok((e.id, data))
    }
}

fn source<'a>(http: &'a reqwest::Client, url: &'a str, headers: &'a [String]) -> Option<Source<'a>> {
    if url.starts_with("http://") || url.starts_with("https://") {
        return Some(Source::Http(http, url, headers));
    }
    let path = url.strip_prefix("file://").unwrap_or(url);
    let path = std::path::PathBuf::from(path);
    path.is_file().then_some(Source::File(path))
}

fn parse_tracks(b: &[u8]) -> Vec<SubTrack> {
    children(b, 0, b.len())
        .iter()
        .filter(|e| e.id == TRACK_ENTRY)
        .filter_map(|e| {
            let mut t = SubTrack::default();
            let mut kind = 0;
            let mut bcp = String::new();
            for c in children(body(b, e), 0, usize::MAX) {
                let v = body(body(b, e), &c);
                match c.id {
                    TRACK_NUMBER => t.number = uint(v),
                    TRACK_TYPE => kind = uint(v),
                    CODEC_ID => t.codec = text(v),
                    LANGUAGE => t.lang = text(v),
                    LANGUAGE_BCP47 => bcp = text(v),
                    NAME => t.name = text(v),
                    FLAG_FORCED => t.forced = uint(v) != 0,
                    _ => {}
                }
            }
            if !bcp.is_empty() {
                t.lang = bcp;
            }
            (kind == SUBTITLE_TYPE).then_some(t)
        })
        .collect()
}

fn parse_cues(b: &[u8], scale: u64, tracks: &mut [SubTrack]) {
    let ms = |ticks: u64| (ticks as f64 * scale as f64 / 1e6).round() as i64;
    for point in children(b, 0, b.len()).iter().filter(|e| e.id == CUE_POINT) {
        let p = body(b, point);
        let mut time = None;
        for c in children(p, 0, p.len()) {
            match c.id {
                CUE_TIME => time = Some(uint(body(p, &c))),
                CUE_TRACK_POSITIONS => {
                    let Some(time) = time else { continue };
                    let pos = body(p, &c);
                    let mut track = None;
                    let mut dur = None;
                    for d in children(pos, 0, pos.len()) {
                        match d.id {
                            CUE_TRACK => track = Some(uint(body(pos, &d))),
                            CUE_DURATION => dur = Some(uint(body(pos, &d))),
                            _ => {}
                        }
                    }
                    if let Some(t) = tracks.iter_mut().find(|t| Some(t.number) == track) {
                        t.cues.push((ms(time), dur.map(ms)));
                    }
                }
                _ => {}
            }
        }
    }
}

pub async fn subtitle_tracks(http: &reqwest::Client, url: &str, headers: &[String]) -> Result<Vec<SubTrack>, String> {
    let src = source(http, url, headers).ok_or("not a readable file")?;
    let head = src.read(0, HEAD_BYTES).await?;
    if header(&head, 0).map(|e| e.id) != Some(EBML) {
        return Err("not a Matroska file".into());
    }
    let seg = children(&head, 0, head.len()).into_iter().find(|e| e.id == SEGMENT).ok_or("no segment")?;
    let base = seg.data as u64;
    let mut scale = 1_000_000;
    let mut cues_at = None;
    let mut tracks_at = None;
    let mut more_seek = None;
    let mut tracks = None;
    let mut seek_heads = vec![];
    for e in children(&head, seg.data, head.len()) {
        if e.size.map_or(true, |s| e.data + s > head.len()) || e.id == CLUSTER {
            break;
        }
        match e.id {
            SEEK_HEAD => seek_heads.push(body(&head, &e).to_vec()),
            INFO => {
                for c in children(body(&head, &e), 0, usize::MAX) {
                    if c.id == TIMESTAMP_SCALE {
                        scale = uint(body(body(&head, &e), &c));
                    }
                }
            }
            TRACKS => tracks = Some(parse_tracks(body(&head, &e))),
            _ => {}
        }
    }
    let read_seek = |b: &[u8], cues_at: &mut Option<u64>, tracks_at: &mut Option<u64>, more: &mut Option<u64>| {
        for s in children(b, 0, b.len()).iter().filter(|e| e.id == SEEK) {
            let s = body(b, s);
            let mut id = None;
            let mut pos = None;
            for c in children(s, 0, s.len()) {
                match c.id {
                    SEEK_ID => id = Some(uint(body(s, &c))),
                    SEEK_POS => pos = Some(base + uint(body(s, &c))),
                    _ => {}
                }
            }
            match id {
                Some(CUES) => *cues_at = cues_at.or(pos),
                Some(TRACKS) => *tracks_at = tracks_at.or(pos),
                Some(SEEK_HEAD) => *more = more.or(pos),
                _ => {}
            }
        }
    };
    for b in &seek_heads {
        read_seek(b, &mut cues_at, &mut tracks_at, &mut more_seek);
    }
    if cues_at.is_none() {
        if let Some(at) = more_seek {
            let (_, b) = src.element(at, SEEK_HEAD, MAX_TRACKS_BYTES).await?;
            read_seek(&b, &mut cues_at, &mut tracks_at, &mut None);
        }
    }
    let mut tracks = match tracks {
        Some(t) => t,
        None => parse_tracks(&src.element(tracks_at.ok_or("no track list")?, TRACKS, MAX_TRACKS_BYTES).await?.1),
    };
    if tracks.is_empty() {
        return Ok(tracks);
    }
    let (_, cues) = src.element(cues_at.ok_or("no index")?, CUES, MAX_CUES_BYTES).await?;
    parse_cues(&cues, scale, &mut tracks);
    Ok(tracks)
}

fn real_durations(t: &SubTrack) -> bool {
    let mut count: std::collections::HashMap<i64, usize> = std::collections::HashMap::new();
    let mut known = 0;
    for d in t.cues.iter().filter_map(|c| c.1).filter(|&d| d >= MIN_SHOWN_MS) {
        *count.entry(d).or_default() += 1;
        known += 1;
    }
    let most = count.values().copied().max().unwrap_or(0);
    known > 0 && (known < MIN_TRACK_CUES || (most as f64) < known as f64 * MAX_SAME_DURATION)
}

fn edges(t: &SubTrack) -> Vec<i64> {
    let ends = real_durations(t);
    let mut out: Vec<i64> = Vec::with_capacity(t.cues.len() * 2);
    for &(a, d) in &t.cues {
        out.push(a);
        if let Some(d) = d.filter(|&d| ends && d >= MIN_SHOWN_MS) {
            out.push(a + d);
        }
    }
    out.sort_unstable();
    out.dedup();
    out
}

pub fn reference_edges(tracks: &[SubTrack]) -> Vec<Vec<i64>> {
    let mut usable: Vec<Vec<i64>> = tracks
        .iter()
        .filter(|t| !t.forced && !t.name.to_lowercase().contains("forced"))
        .filter(|t| t.cues.len() >= MIN_TRACK_CUES)
        .map(edges)
        .collect();
    usable.sort_by_key(|c| std::cmp::Reverse(c.len()));
    usable.dedup();
    usable
}

#[cfg(test)]
mod tests {
    use super::*;

    fn el(id: &[u8], data: &[u8]) -> Vec<u8> {
        let mut v = id.to_vec();
        let n = data.len() as u64;
        v.extend_from_slice(&[0x08, (n >> 48) as u8, (n >> 40) as u8, (n >> 32) as u8, (n >> 24) as u8, (n >> 16) as u8, (n >> 8) as u8, n as u8]);
        v[id.len()] = 0x01;
        v.extend_from_slice(data);
        v
    }

    fn cue(time: u8, track: u8, dur: Option<u8>) -> Vec<u8> {
        let mut pos = el(&[0xF7], &[track]);
        if let Some(d) = dur {
            pos.extend(el(&[0xB2], &[0, d]));
        }
        let mut p = el(&[0xB3], &[0, time]);
        p.extend(el(&[0xB7], &pos));
        el(&[0xBB], &p)
    }

    #[test]
    fn reads_cue_times_and_durations_per_track() {
        let mut t1 = el(&[0xD7], &[3]);
        t1.extend(el(&[0x83], &[17]));
        t1.extend(el(&[0x86], b"S_TEXT/UTF8"));
        t1.extend(el(&[0x22, 0xB5, 0x9C], b"eng"));
        let mut tracks = parse_tracks(&el(&[0xAE], &t1));
        assert_eq!(tracks.len(), 1);
        let mut cues = cue(10, 3, Some(25));
        cues.extend(cue(40, 1, None));
        cues.extend(cue(90, 3, Some(1)));
        parse_cues(&cues, 10_000_000, &mut tracks);
        assert_eq!(tracks[0].cues, vec![(100, Some(250)), (900, Some(10))]);
        assert_eq!(edges(&tracks[0]), vec![100, 350, 900]);
    }

    #[test]
    fn keeps_full_tracks_and_drops_forced_and_tiny_ones() {
        let make = |number, lang: &str, name: &str, forced, n: i64| SubTrack {
            number,
            lang: lang.into(),
            name: name.into(),
            codec: "S_TEXT/UTF8".into(),
            forced,
            cues: (0..n).map(|i| (i * 4_000, Some(1_000 + (i % 7) * 150))).collect(),
        };
        let tracks = vec![make(3, "eng", "forced", false, 400), make(4, "fre", "", false, 900), make(5, "eng", "", false, 800), make(6, "eng", "", true, 950), make(7, "und", "", false, 20)];
        let lens: Vec<usize> = reference_edges(&tracks).iter().map(|c| c.len()).collect();
        assert_eq!(lens, vec![1800, 1600]);
    }

    #[test]
    fn ignores_one_duration_written_for_every_cue() {
        let track = SubTrack {
            number: 5,
            lang: String::new(),
            name: String::new(),
            codec: "S_HDMV/PGS".into(),
            forced: false,
            cues: (0..300).map(|i| (i * 2_000 + (i % 5) * 37, Some(1_000))).collect(),
        };
        assert_eq!(edges(&track).len(), 300);
    }
}
