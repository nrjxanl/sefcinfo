import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadData } from './firebase.js';

const STAGE_DIST_THRESHOLD = 75;
const ZONE_FOCUS_EXIT_DIST = 55;
const OVERVIEW_TARGET = new THREE.Vector3(0, 4, 0);
const OVERVIEW_POS = new THREE.Vector3(-96, 98, 134);
const FOV_PRESETS = [35, 55, 75];
const CHEERING_ZONES = new Set(['S6', 'S7', 'S8']);
const CHEERING_NOTICE = '응원으로 시야가 제한될 수 있습니다.';
const STAND_ORDER = ['S', 'W', 'E', 'N'];
const STAND_LABELS = {
    S: 'S(응원석)',
    W: 'W',
    E: 'E',
    N: 'N(원정석)',
};
const ZONE_SUB_LABELS = {
    W2: '테이블석',
    W5: '테이블석',
    W3: '피크닉석',
    W4: '바테이블석',
    W14: '컴포테이블석',
    S6: '응원석',
    S7: '응원석',
    S8: '응원석',
};

function getZoneSubLabel(zoneId) {
    return ZONE_SUB_LABELS[zoneId] || '';
}

function getZoneStandText(zone) {
    if (!zone) return '';
    if (CHEERING_ZONES.has(zone.id)) return 'S석(응원석)';
    if (zone.stand === 'N') return 'N석(원정석)';
    return `${zone.stand}석`;
}

function getZoneRoofText(zone) {
    return zone?.stand === 'W' ? '지붕 O' : '지붕 X';
}

function getZoneTicketInfo(zone) {
    if (!zone) {
        return { hoverPrice: '', rows: [] };
    }
    const id = zone.id;
    if (id === 'W2' || id === 'W5') {
        return {
            hoverPrice: '23,000원(1인)',
            rows: [{ type: '전연령(1인)', advance: '23,000원', onsite: '27,000원' }],
        };
    }
    if (id === 'W4') {
        return {
            hoverPrice: '28,000원(1인)',
            rows: [{ type: '전연령(1인)', advance: '28,000원', onsite: '32,000원' }],
        };
    }
    if (id === 'W14') {
        return {
            hoverPrice: '1인 38,000원 · 2인 76,000원',
            rows: [
                { type: '1인석', advance: '38,000원', onsite: '42,000원' },
                { type: '2인석', advance: '76,000원', onsite: '84,000원' },
            ],
        };
    }
    if (id === 'W3') {
        return {
            hoverPrice: '120,000원(6인)',
            rows: [{ type: '전연령(6인)', advance: '120,000원', onsite: '126,000원' }],
        };
    }
    if (zone.stand === 'W') {
        return {
            hoverPrice: '16,000원',
            rows: [
                { type: '성인', advance: '16,000원', onsite: '19,000원' },
                { type: '청소년/어린이', advance: '8,000원', onsite: '11,000원' },
            ],
        };
    }
    if (zone.stand === 'N') {
        return {
            hoverPrice: '11,000원',
            rows: [
                { type: '성인', advance: '11,000원', onsite: '14,000원' },
                { type: '청소년/어린이', advance: '6,000원', onsite: '9,000원' },
            ],
        };
    }
    return {
        hoverPrice: '11,000원',
        rows: [
            { type: '성인', advance: '11,000원', onsite: '14,000원' },
            { type: '청소년/어린이', advance: '6,000원', onsite: '9,000원' },
        ],
    };
}

/**
 * Merges multiple non-indexed or indexed BufferGeometries (position + normal) into one.
 */
export function mergeBufferGeometries(geometries) {
    if (!geometries || geometries.length === 0) {
        const empty = new THREE.BufferGeometry();
        empty.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
        empty.setAttribute('normal', new THREE.Float32BufferAttribute([], 3));
        return empty;
    }
    let totalVerts = 0;
    const expanded = geometries.map(g => (g.index ? g.toNonIndexed() : g));
    for (const g of expanded) {
        totalVerts += g.attributes.position.count;
    }
    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    let offset = 0;

    for (const g of expanded) {
        if (!g.attributes.normal) g.computeVertexNormals();
        const pos = g.attributes.position.array;
        const norm = g.attributes.normal.array;
        positions.set(pos, offset);
        normals.set(norm, offset);
        offset += pos.length;
    }

    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    return merged;
}

/**
 * Creates a realistic folding stadium seat geometry (pan + backrest + armrests) grounded at y=0.
 */
export function createSeatGeometry(isTable = false) {
    const w = isTable ? 0.43 : 0.37;
    const base = new THREE.BoxGeometry(w, 0.08, 0.38);
    base.translate(0, 0.36, 0.05);

    const back = new THREE.BoxGeometry(w, 0.44, 0.07);
    back.rotateX(-0.08);
    back.translate(0, 0.59, -0.13);

    const ped = new THREE.BoxGeometry(0.10, 0.34, 0.14);
    ped.translate(0, 0.17, -0.02);

    const armL = new THREE.BoxGeometry(0.032, 0.045, 0.28);
    armL.translate(-w / 2 - 0.008, 0.53, 0.01);

    const armR = new THREE.BoxGeometry(0.032, 0.045, 0.28);
    armR.translate(w / 2 + 0.008, 0.53, 0.01);

    return mergeBufferGeometries([base, back, ped, armL, armR]);
}

/**
 * Creates a single table-seat desk unit geometry (kept for API compatibility).
 */
export function createTableGeometry() {
    const top = new THREE.BoxGeometry(0.62, 0.05, 0.34);
    top.translate(0, 0.76, 0.44);

    const legL = new THREE.BoxGeometry(0.05, 0.76, 0.05);
    legL.translate(-0.24, 0.38, 0.46);

    const legR = new THREE.BoxGeometry(0.05, 0.76, 0.05);
    legR.translate(0.24, 0.38, 0.46);

    return mergeBufferGeometries([top, legL, legR]);
}

/**
 * Creates a 2-person black table unit geometry matching Mokdong W-stand ComforTable / table seats.
 */
export function createPairTableGeometry() {
    const top = new THREE.BoxGeometry(1.14, 0.05, 0.36);
    top.translate(0, 0.76, 0.45);

    const legL = new THREE.BoxGeometry(0.05, 0.76, 0.05);
    legL.translate(-0.48, 0.38, 0.46);

    const legR = new THREE.BoxGeometry(0.05, 0.76, 0.05);
    legR.translate(0.48, 0.38, 0.46);

    return mergeBufferGeometries([top, legL, legR]);
}

function samplePolyline(pts, u) {
    if (!pts || pts.length === 0) return [0, 0];
    if (pts.length === 1) return pts[0];
    const scaled = Math.max(0, Math.min(1, u)) * (pts.length - 1);
    const i = Math.min(pts.length - 2, Math.floor(scaled));
    const t = scaled - i;
    return [
        pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t,
        pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t,
    ];
}

/**
 * Computes exact 3D world coordinate and inward facing yaw for a seat within a zone.
 */
export function interpolateSeatPosition(zone, rowIdx, rowCount, colIdx, colCount) {
    const f0 = zone.frontEdge[0] || [0, 0];
    const fLast = zone.frontEdge[zone.frontEdge.length - 1] || f0;
    const b0 = zone.backEdge[0] || [0, 0];
    const bLast = zone.backEdge[zone.backEdge.length - 1] || b0;
    const approxW = (
        Math.hypot(fLast[0] - f0[0], fLast[1] - f0[1]) +
        Math.hypot(bLast[0] - b0[0], bLast[1] - b0[1])
    ) * 0.5;
    const sideMargin = zone.isTable ? 0.36 : 0.26;
    const uMargin = colCount <= 2
        ? 0.5
        : Math.max(0.015, Math.min(0.06, sideMargin / Math.max(3, approxW)));
    const u = colCount > 1
        ? uMargin + (1 - 2 * uMargin) * (colIdx / (colCount - 1))
        : 0.5;

    const [fx, fz] = samplePolyline(zone.frontEdge, u);
    const [bx, bz] = samplePolyline(zone.backEdge, u);

    let v = rowCount > 0 ? (rowIdx + 0.48) / rowCount : 0.5;
    if (zone.tapered && zone.rowTread) {
        const localDepth = Math.hypot(bx - fx, bz - fz);
        v = Math.min(0.94, ((rowIdx + 0.48) * Number(zone.rowTread)) / Math.max(0.5, localDepth));
    }

    const x = fx + (bx - fx) * v;
    const z = fz + (bz - fz) * v;
    const y = (Number(zone.elevation) || 2.0) + rowIdx * (Number(zone.rowRise) || 0.30);

    const dx = fx - bx;
    const dz = fz - bz;
    const yaw = (Math.hypot(dx, dz) > 0.001)
        ? Math.atan2(dx, dz)
        : Math.atan2(-x, -z);

    return { x, y, z, yaw };
}

function createSkyDome() {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0.0, '#6d9cd2');
    grad.addColorStop(0.35, '#a8c8e8');
    grad.addColorStop(0.55, '#dce8f4');
    grad.addColorStop(0.70, '#e8eef5');
    grad.addColorStop(1.0, '#cfd8e3');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Soft realistic clouds near horizon
    for (let i = 0; i < 36; i++) {
        const cx = ((i * 193) % 1024);
        const cy = 170 + ((i * 67) % 110);
        const rx = 55 + ((i * 29) % 75);
        const ry = 12 + ((i * 13) % 18);
        const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
        g.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
        g.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const geo = new THREE.SphereGeometry(720, 32, 20);
    const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false });
    return new THREE.Mesh(geo, mat);
}

function createBowlFloorMesh(pitchLength = 105, pitchWidth = 68, trackCfg = {}) {
    const worldW = 260;
    const worldH = 190;
    const canvas = document.createElement('canvas');
    canvas.width = 2048;
    canvas.height = 1440;
    const ctx = canvas.getContext('2d');

    const pxPerM_X = canvas.width / worldW;
    const pxPerM_Y = canvas.height / worldH;
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;

    // Transparent outside the stadium oval so the base ground plane stays uniform
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const straightHalf = (trackCfg.straightLength || 84.4) / 2;
    const innerR = trackCfg.innerRadius || 36.5;
    const lanes = trackCfg.lanes || 8;
    const laneW = trackCfg.laneWidth || 1.22;
    const outerR = innerR + lanes * laneW;

    const traceCapsule = (radius) => {
        const sh = straightHalf * pxPerM_X;
        const rx = radius * pxPerM_X;
        const ry = radius * pxPerM_Y;
        ctx.beginPath();
        ctx.moveTo(cx - sh, cy - ry);
        ctx.lineTo(cx + sh, cy - ry);
        ctx.ellipse(cx + sh, cy, rx, ry, 0, -Math.PI / 2, Math.PI / 2, false);
        ctx.lineTo(cx - sh, cy + ry);
        ctx.ellipse(cx - sh, cy, rx, ry, 0, Math.PI / 2, Math.PI * 1.5, false);
        ctx.closePath();
    };

    // Outer stadium concourse ring matching stadium exterior ellipse
    ctx.beginPath();
    ctx.ellipse(cx, cy, 115.5 * pxPerM_X, 81.5 * pxPerM_Y, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#c5cad1';
    ctx.fill();

    // Inner teal-green urethane apron (matches Mokdong photo)
    traceCapsule(51.5);
    ctx.fillStyle = '#477e66';
    ctx.fill();

    // Terracotta red running track fill
    traceCapsule(outerR);
    ctx.fillStyle = '#9c4335';
    ctx.fill();

    // W-side straight warm-up sprint extension
    ctx.fillStyle = '#9c4335';
    ctx.fillRect(
        cx - (straightHalf + 8) * pxPerM_X,
        cy + (outerR - 0.1) * pxPerM_Y,
        (straightHalf * 2 + 16) * pxPerM_X,
        3.2 * pxPerM_Y
    );

    // Crisp white 8 lane markings
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.88)';
    ctx.lineWidth = 2.1;
    for (let l = 0; l <= lanes; l++) {
        traceCapsule(innerR + l * laneW);
        ctx.stroke();
    }

    // Start & finish white tick lines on both straights
    ctx.lineWidth = 3;
    for (const sx of [-straightHalf * 0.65, 0, straightHalf * 0.65]) {
        const xPx = cx + sx * pxPerM_X;
        ctx.beginPath();
        ctx.moveTo(xPx, cy - outerR * pxPerM_Y);
        ctx.lineTo(xPx, cy - innerR * pxPerM_Y);
        ctx.moveTo(xPx, cy + innerR * pxPerM_Y);
        ctx.lineTo(xPx, cy + outerR * pxPerM_Y);
        ctx.stroke();
    }

    // Inner track interior: teal urethane D-zones + sandpit + grass skirt
    traceCapsule(innerR);
    ctx.fillStyle = '#477e66';
    ctx.fill();

    // Terracotta D-zones behind goals (Mokdong track curve fill)
    ctx.save();
    traceCapsule(innerR - 0.6);
    ctx.clip();
    ctx.fillStyle = '#9c4335';
    ctx.fillRect(cx - (straightHalf + innerR) * pxPerM_X, cy - innerR * pxPerM_Y, (straightHalf + innerR - pitchLength / 2 - 2) * pxPerM_X, innerR * 2 * pxPerM_Y);
    ctx.fillRect(cx + (pitchLength / 2 + 2) * pxPerM_X, cy - innerR * pxPerM_Y, (straightHalf + innerR) * pxPerM_X, innerR * 2 * pxPerM_Y);
    // Long jump runway & sand pit behind N goal
    ctx.fillStyle = '#c9b18f';
    ctx.fillRect(cx - 67 * pxPerM_X, cy + 12 * pxPerM_Y, 10 * pxPerM_X, 3.6 * pxPerM_Y);
    ctx.restore();

    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 8;
    tex.colorSpace = THREE.SRGBColorSpace;
    const geo = new THREE.PlaneGeometry(worldW, worldH);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({
            map: tex,
            roughness: 0.92,
            metalness: 0.02,
            transparent: true,
            alphaTest: 0.05,
        })
    );
    mesh.position.y = 0.01;
    return mesh;
}

function createPitchTexture(pitchLength = 105, pitchWidth = 68) {
    const canvas = document.createElement('canvas');
    canvas.width = 2048;
    canvas.height = 1360;
    const ctx = canvas.getContext('2d');

    const apronW = pitchLength + 1.6;
    const apronH = pitchWidth + 1.4;
    const pxPerM_X = canvas.width / apronW;
    const pxPerM_Y = canvas.height / apronH;
    const ox = (apronW - pitchLength) * 0.5 * pxPerM_X;
    const oy = (apronH - pitchWidth) * 0.5 * pxPerM_Y;
    const pw = pitchLength * pxPerM_X;
    const ph = pitchWidth * pxPerM_Y;

    // Base grass + 18 realistic mowing stripes
    const stripes = 18;
    const sw = pw / stripes;
    ctx.fillStyle = '#317c3a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (let i = 0; i < stripes; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#3a8c43' : '#2f7838';
        ctx.fillRect(ox + i * sw, oy, sw + 1, ph);
    }

    // Subtle organic pitch wear texture
    ctx.fillStyle = 'rgba(20, 45, 18, 0.045)';
    for (let i = 0; i < 600; i++) {
        const rx = (i * 73) % canvas.width;
        const ry = (i * 137) % canvas.height;
        ctx.fillRect(rx, ry, 14, 14);
    }

    // Crisp white FIFA markings
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.lineWidth = 4.2;

    ctx.strokeRect(ox, oy, pw, ph);

    const cx = ox + pw / 2;
    const cy = oy + ph / 2;
    ctx.beginPath();
    ctx.moveTo(cx, oy);
    ctx.lineTo(cx, oy + ph);
    ctx.stroke();

    const rCenter = 9.15 * pxPerM_X;
    ctx.beginPath();
    ctx.arc(cx, cy, rCenter, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
    ctx.fill();

    const penW = 16.5 * pxPerM_X;
    const penH = 40.32 * pxPerM_Y;
    const goalW = 5.5 * pxPerM_X;
    const goalH = 18.32 * pxPerM_Y;
    const penSpotDist = 11 * pxPerM_X;

    ctx.strokeRect(ox, cy - penH / 2, penW, penH);
    ctx.strokeRect(ox, cy - goalH / 2, goalW, goalH);
    ctx.beginPath(); ctx.arc(ox + penSpotDist, cy, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(ox + penSpotDist, cy, rCenter, -0.92, 0.92); ctx.stroke();

    ctx.strokeRect(ox + pw - penW, cy - penH / 2, penW, penH);
    ctx.strokeRect(ox + pw - goalW, cy - goalH / 2, goalW, goalH);
    ctx.beginPath(); ctx.arc(ox + pw - penSpotDist, cy, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(ox + pw - penSpotDist, cy, rCenter, Math.PI - 0.92, Math.PI + 0.92); ctx.stroke();

    const cr = 1.6 * pxPerM_X;
    ctx.beginPath(); ctx.arc(ox, oy, cr, 0, Math.PI / 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(ox + pw, oy, cr, Math.PI / 2, Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.arc(ox + pw, oy + ph, cr, Math.PI, Math.PI * 1.5); ctx.stroke();
    ctx.beginPath(); ctx.arc(ox, oy + ph, cr, Math.PI * 1.5, Math.PI * 2); ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 8;
    tex.colorSpace = THREE.SRGBColorSpace;
    return { tex, apronW, apronH };
}

function createGoalNetTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 128, 128);
    ctx.strokeStyle = 'rgba(245, 248, 252, 0.72)';
    ctx.lineWidth = 4;
    for (let i = 0; i <= 128; i += 16) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 128); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(128, i); ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(5, 2);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

function createGoalMesh(xPos, netTex) {
    const group = new THREE.Group();
    const postMat = new THREE.MeshStandardMaterial({ color: 0xfafafa, roughness: 0.25 });
    const netMat = new THREE.MeshBasicMaterial({
        map: netTex,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
    });

    const w = 7.32;
    const h = 2.44;
    const d = 2.0;
    const dir = xPos > 0 ? 1 : -1;

    const postGeo = new THREE.CylinderGeometry(0.06, 0.06, h, 8);
    const p1 = new THREE.Mesh(postGeo, postMat);
    p1.position.set(xPos, h / 2, -w / 2);
    const p2 = new THREE.Mesh(postGeo, postMat);
    p2.position.set(xPos, h / 2, w / 2);

    const barGeo = new THREE.CylinderGeometry(0.06, 0.06, w, 8);
    barGeo.rotateX(Math.PI / 2);
    const bar = new THREE.Mesh(barGeo, postMat);
    bar.position.set(xPos, h, 0);

    // Stanchion posts at back
    const backPostGeo = new THREE.CylinderGeometry(0.035, 0.035, h, 6);
    const bp1 = new THREE.Mesh(backPostGeo, postMat);
    bp1.position.set(xPos + dir * d, h / 2, -w / 2);
    const bp2 = new THREE.Mesh(backPostGeo, postMat);
    bp2.position.set(xPos + dir * d, h / 2, w / 2);

    const backNet = new THREE.Mesh(new THREE.PlaneGeometry(w, h), netMat);
    backNet.rotation.y = Math.PI / 2;
    backNet.position.set(xPos + dir * d, h / 2, 0);

    const topNet = new THREE.Mesh(new THREE.PlaneGeometry(d, w), netMat);
    topNet.rotation.x = Math.PI / 2;
    topNet.position.set(xPos + (dir * d) / 2, h, 0);

    const sideNetGeo = new THREE.PlaneGeometry(d, h);
    const sNet1 = new THREE.Mesh(sideNetGeo, netMat);
    sNet1.position.set(xPos + (dir * d) / 2, h / 2, -w / 2);
    const sNet2 = new THREE.Mesh(sideNetGeo, netMat);
    sNet2.position.set(xPos + (dir * d) / 2, h / 2, w / 2);

    group.add(p1, p2, bar, bp1, bp2, backNet, topNet, sNet1, sNet2);
    return group;
}

function createFieldsideDetails(pitchL, pitchW) {
    const group = new THREE.Group();

    // 4 Corner Flags
    const flagPoleGeo = new THREE.CylinderGeometry(0.03, 0.03, 1.5, 6);
    const flagPoleMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
    const pennantMat = new THREE.MeshStandardMaterial({ color: 0x000060, side: THREE.DoubleSide });
    const pennantGeo = new THREE.PlaneGeometry(0.42, 0.28);
    for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
            const pole = new THREE.Mesh(flagPoleGeo, flagPoleMat);
            pole.position.set(sx * pitchL / 2, 0.75, sz * pitchW / 2);
            const flag = new THREE.Mesh(pennantGeo, pennantMat);
            flag.position.set(sx * pitchL / 2 + 0.2, 1.32, sz * pitchW / 2);
            group.add(pole, flag);
        }
    }

    // LED Perimeter A-boards (E-side touchline & N/S behind goals) with dark navy base and white SEFCiNFO logos
    const ledCanvas = document.createElement('canvas');
    ledCanvas.width = 1024;
    ledCanvas.height = 128;
    const lctx = ledCanvas.getContext('2d');
    const drawLedBackground = () => {
        lctx.fillStyle = '#0b1530';
        lctx.fillRect(0, 0, ledCanvas.width, ledCanvas.height);
        lctx.fillStyle = '#2b3c66';
        lctx.fillRect(0, 0, ledCanvas.width, 4);
        lctx.fillRect(0, ledCanvas.height - 4, ledCanvas.width, 4);
    };
    drawLedBackground();

    const ledTexSide = new THREE.CanvasTexture(ledCanvas);
    ledTexSide.wrapS = THREE.RepeatWrapping;
    ledTexSide.repeat.set(12, 1);
    ledTexSide.colorSpace = THREE.SRGBColorSpace;
    ledTexSide.anisotropy = 8;

    const ledTexEnd = new THREE.CanvasTexture(ledCanvas);
    ledTexEnd.wrapS = THREE.RepeatWrapping;
    ledTexEnd.repeat.set(6, 1);
    ledTexEnd.colorSpace = THREE.SRGBColorSpace;
    ledTexEnd.anisotropy = 8;

    const logoImg = new Image();
    logoImg.onload = () => {
        drawLedBackground();
        const natW = logoImg.naturalWidth || 906.943;
        const natH = logoImg.naturalHeight || 110;
        const ratio = natW / natH;
        let drawH = 74;
        let drawW = drawH * ratio;
        if (drawW > 720) {
            drawW = 720;
            drawH = drawW / ratio;
        }
        const tintCanvas = document.createElement('canvas');
        tintCanvas.width = Math.max(1, Math.round(drawW));
        tintCanvas.height = Math.max(1, Math.round(drawH));
        const tctx = tintCanvas.getContext('2d');
        tctx.drawImage(logoImg, 0, 0, tintCanvas.width, tintCanvas.height);
        tctx.globalCompositeOperation = 'source-in';
        tctx.fillStyle = '#faf6f5';
        tctx.fillRect(0, 0, tintCanvas.width, tintCanvas.height);
        const drawX = (ledCanvas.width - drawW) / 2;
        const drawY = (ledCanvas.height - drawH) / 2;
        lctx.drawImage(tintCanvas, drawX, drawY, drawW, drawH);
        ledTexSide.needsUpdate = true;
        ledTexEnd.needsUpdate = true;
    };
    logoImg.src = new URL('./files/sefcinfo.svg', import.meta.url).href;

    const ledFrontSideMat = new THREE.MeshBasicMaterial({ map: ledTexSide });
    const ledFrontEndMat = new THREE.MeshBasicMaterial({ map: ledTexEnd });
    const ledBackMat = new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.75 });
    const eBoardMats = [ledBackMat, ledBackMat, ledBackMat, ledBackMat, ledFrontSideMat, ledBackMat];

    const eBoard = new THREE.Mesh(new THREE.BoxGeometry(96, 1.0, 0.32), eBoardMats);
    eBoard.position.set(0, 0.5, -(pitchW / 2 + 2.4));
    group.add(eBoard);

    // Goal-line boards behind N and S goals
    const endBoardMats = [ledFrontEndMat, ledBackMat, ledBackMat, ledBackMat, ledBackMat, ledBackMat];
    const nBoard = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.0, 48), endBoardMats);
    nBoard.position.set(-(pitchL / 2 + 3.0), 0.5, 0);
    const sBoard = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.0, 48), [ledBackMat, ledFrontEndMat, ledBackMat, ledBackMat, ledBackMat, ledBackMat]);
    sBoard.position.set(pitchL / 2 + 3.0, 0.5, 0);
    group.add(nBoard, sBoard);

    // W-side Arched Navy/White Striped Team Benches (matching mokdong_W5_3_12.jpg)
    const benchCanvas = document.createElement('canvas');
    benchCanvas.width = 512;
    benchCanvas.height = 128;
    const bctx = benchCanvas.getContext('2d');
    for (let i = 0; i < 12; i++) {
        bctx.fillStyle = i % 2 === 0 ? '#0e1d4a' : '#f4f6fa';
        bctx.fillRect((i * 512) / 12, 0, 512 / 12 + 1, 128);
    }
    const benchTex = new THREE.CanvasTexture(benchCanvas);
    benchTex.colorSpace = THREE.SRGBColorSpace;
    const benchShellMat = new THREE.MeshStandardMaterial({ map: benchTex, roughness: 0.45, side: THREE.DoubleSide });
    const benchSeatMat = new THREE.MeshStandardMaterial({ color: 0x101c42, roughness: 0.6 });

    for (const bx of [-17.5, 17.5]) {
        const canopyGeo = new THREE.CylinderGeometry(1.45, 1.45, 9.2, 14, 1, true, 0, Math.PI);
        canopyGeo.rotateZ(Math.PI / 2);
        const canopy = new THREE.Mesh(canopyGeo, benchShellMat);
        canopy.position.set(bx, 0.9, pitchW / 2 + 3.8);
        const seats = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.55, 0.65), benchSeatMat);
        seats.position.set(bx, 0.28, pitchW / 2 + 4.1);
        group.add(canopy, seats);
    }

    // Center Walkout Arch + Runway Carpet + 4th Official Glass Booth
    const archMat = new THREE.MeshStandardMaterial({ color: 0x0b163b, roughness: 0.4 });
    const archGeo = new THREE.TorusGeometry(2.0, 0.45, 8, 18, Math.PI);
    const arch = new THREE.Mesh(archGeo, archMat);
    arch.position.set(0, 0.1, pitchW / 2 + 4.2);
    const carpet = new THREE.Mesh(
        new THREE.PlaneGeometry(3.4, 11.5),
        new THREE.MeshStandardMaterial({ color: 0x101c42, roughness: 0.85 })
    );
    carpet.rotation.x = -Math.PI / 2;
    carpet.position.set(0, 0.03, pitchW / 2 + 8.5);

    const glassBooth = new THREE.Mesh(
        new THREE.BoxGeometry(3.2, 1.9, 1.2),
        new THREE.MeshStandardMaterial({ color: 0x8fb4d8, transparent: true, opacity: 0.48, roughness: 0.2 })
    );
    glassBooth.position.set(-5.2, 0.95, pitchW / 2 + 3.8);
    group.add(arch, carpet, glassBooth);

    return group;
}

function createMokdongRoof(roof) {
    const group = new THREE.Group();
    const rw = (roof.xEnd - roof.xStart) || 104;
    const rd = (roof.zOuter - roof.zInner) || 29.5;
    const cx = (roof.xStart + roof.xEnd) / 2;
    const cz = (roof.zInner + roof.zOuter) / 2;
    const cy = (roof.yInner + roof.yOuter) / 2;
    const slope = Math.atan2(roof.yOuter - roof.yInner, rd);

    // Main sloped canopy slab (white/silver metal roof + dark underside)
    const topMat = new THREE.MeshStandardMaterial({ color: 0xe6eaf0, roughness: 0.45, metalness: 0.18 });
    const underMat = new THREE.MeshStandardMaterial({ color: 0x2c3442, roughness: 0.7 });
    const roofMaterials = [topMat, topMat, topMat, underMat, topMat, topMat];
    const roofMesh = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.42, rd), roofMaterials);
    roofMesh.position.set(cx, cy, cz);
    roofMesh.rotation.x = slope;
    group.add(roofMesh);

    // Cobalt blue external V-truss space frame mounted ABOVE the front roof edge (matching mokdong_E6_3_20.jpg)
    const blueGeoms = [];
    const frontBeam = new THREE.BoxGeometry(rw + 1.4, 0.52, 0.65);
    frontBeam.translate(cx, roof.yInner - 0.12, roof.zInner - 0.25);
    blueGeoms.push(frontBeam);

    const topChord = new THREE.BoxGeometry(rw + 0.8, 0.34, 0.42);
    topChord.translate(cx, roof.yInner + 1.55, roof.zInner + 2.3);
    blueGeoms.push(topChord);

    const numBays = 16;
    const bayW = rw / numBays;
    for (let i = 0; i < numBays; i++) {
        const x0 = roof.xStart + i * bayW;
        const x1 = x0 + bayW;
        const xm = (x0 + x1) / 2;
        const dx = bayW * 0.5;
        const dy = 1.65;
        const dz = 2.55;
        const strutLen = Math.hypot(dx, dy, dz);

        // Two diagonal V-struts per bay rising above roof edge
        for (const startX of [x0, x1]) {
            const pA = new THREE.Vector3(startX, roof.yInner + 0.05, roof.zInner - 0.2);
            const pB = new THREE.Vector3(xm, roof.yInner + 1.55, roof.zInner + 2.3);
            const mid = pA.clone().add(pB).multiplyScalar(0.5);
            const sGeo = new THREE.BoxGeometry(0.18, strutLen, 0.18);
            const q = new THREE.Quaternion().setFromUnitVectors(
                new THREE.Vector3(0, 1, 0),
                pB.clone().sub(pA).normalize()
            );
            sGeo.applyQuaternion(q);
            sGeo.translate(mid.x, mid.y, mid.z);
            blueGeoms.push(sGeo);
        }

        // Cross purlin under roof every bay
        const purlin = new THREE.BoxGeometry(0.22, 0.34, rd * 0.96);
        purlin.rotateX(slope);
        purlin.translate(x0, cy - 0.32, cz);
        blueGeoms.push(purlin);
    }

    const blueTrussMat = new THREE.MeshStandardMaterial({
        color: roof.color || '#1b5da8',
        roughness: 0.42,
        metalness: 0.35,
    });
    group.add(new THREE.Mesh(mergeBufferGeometries(blueGeoms), blueTrussMat));

    // LED light strips tucked under front edge
    const lightStripMat = new THREE.MeshBasicMaterial({ color: 0xfffce8 });
    const lightStrip = new THREE.Mesh(
        new THREE.BoxGeometry(rw * 0.92, 0.16, 0.24),
        lightStripMat
    );
    lightStrip.position.set(cx, roof.yInner - 0.48, roof.zInner + 1.0);
    group.add(lightStrip);

    // Rear support pillars
    const colGeoms = [];
    for (let i = 0; i <= 9; i++) {
        const px = roof.xStart + 2 + ((rw - 4) * i) / 9;
        const col = new THREE.CylinderGeometry(0.36, 0.46, roof.yOuter, 8);
        col.translate(px, roof.yOuter / 2, roof.zOuter - 1.2);
        colGeoms.push(col);
    }
    group.add(new THREE.Mesh(
        mergeBufferGeometries(colGeoms),
        new THREE.MeshStandardMaterial({ color: 0xb6bec8, roughness: 0.55 })
    ));

    // Compact W-stand center Broadcast / Press Box at rear 2nd tier (matching mokdong_E6_3_20.jpg)
    const pressWall = new THREE.Mesh(
        new THREE.BoxGeometry(13.5, 3.2, 3.8),
        new THREE.MeshStandardMaterial({ color: 0xd9dee5, roughness: 0.65 })
    );
    pressWall.position.set(0, roof.yOuter - 2.4, 75.6);
    const pressGlass = new THREE.Mesh(
        new THREE.BoxGeometry(11.4, 1.8, 0.32),
        new THREE.MeshStandardMaterial({ color: 0x1d2d44, roughness: 0.18, metalness: 0.6 })
    );
    pressGlass.position.set(0, roof.yOuter - 2.2, 73.6);
    group.add(pressWall, pressGlass);

    return {
        group,
        stand: roof.stand || 'W',
        fadeMaterials: [topMat, underMat, blueTrussMat, lightStripMat],
    };
}

function createFloodlightTower(fl) {
    const group = new THREE.Group();
    const h = fl.height || 46;
    const towerGeoms = [];

    // 2 parallel steel columns (ladder-frame Mokdong tower)
    for (const offset of [-1.05, 1.05]) {
        const shaft = new THREE.CylinderGeometry(0.32, 0.52, h, 8);
        shaft.translate(offset, h / 2, 0);
        towerGeoms.push(shaft);
    }
    for (let level = 1; level <= 7; level++) {
        const y = (h * level) / 8;
        const rung = new THREE.BoxGeometry(2.3, 0.35, 0.35);
        rung.translate(0, y, 0);
        towerGeoms.push(rung);
    }

    const towerMat = new THREE.MeshStandardMaterial({ color: 0xc2c9d1, roughness: 0.5, metalness: 0.32 });
    const towerMesh = new THREE.Mesh(mergeBufferGeometries(towerGeoms), towerMat);
    group.add(towerMesh);

    // Floodlight head facing stadium center
    const headGroup = new THREE.Group();
    const headFrame = new THREE.Mesh(
        new THREE.BoxGeometry(7.4, 4.4, 1.1),
        new THREE.MeshStandardMaterial({ color: 0x3b424f, roughness: 0.55, metalness: 0.35 })
    );

    const lampCanvas = document.createElement('canvas');
    lampCanvas.width = 256;
    lampCanvas.height = 160;
    const lctx = lampCanvas.getContext('2d');
    lctx.fillStyle = '#252b34';
    lctx.fillRect(0, 0, 256, 160);
    for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 9; c++) {
            lctx.fillStyle = '#fff9df';
            lctx.fillRect(14 + c * 26, 14 + r * 28, 18, 20);
        }
    }
    const lampTex = new THREE.CanvasTexture(lampCanvas);
    lampTex.colorSpace = THREE.SRGBColorSpace;
    const lampFace = new THREE.Mesh(
        new THREE.PlaneGeometry(6.9, 3.9),
        new THREE.MeshBasicMaterial({ map: lampTex })
    );
    lampFace.position.z = 0.58;
    headGroup.add(headFrame, lampFace);
    headGroup.position.set(0, h + 1.4, 0);

    const distToCenter = Math.hypot(fl.x, fl.z) || 1;
    const tiltDown = Math.atan2(h + 1.4, distToCenter);
    headGroup.rotation.set(tiltDown, 0, 0);

    group.position.set(fl.x, 0, fl.z);
    group.lookAt(0, 0, 0);
    group.add(headGroup);
    return group;
}

function createMokdongScoreboard(sb) {
    const sbGroup = new THREE.Group();
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x202632, roughness: 0.55 });
    const bezelMat = new THREE.MeshStandardMaterial({ color: 0x323b4a, roughness: 0.5 });

    // Twin support pylons ending cleanly below housing bottom (no overlap)
    const legH = Math.max(1, sb.y - sb.height / 2 - 0.6);
    for (const off of [-sb.width * 0.28, sb.width * 0.28]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(1.1, legH, 1.0), frameMat);
        leg.position.set(off, -sb.y + legH / 2, -0.4);
        sbGroup.add(leg);
    }

    // Main housing positioned behind local z=0 so front LED screen has zero Z-fighting
    const housing = new THREE.Mesh(new THREE.BoxGeometry(sb.width + 1.6, sb.height + 1.2, 0.8), frameMat);
    housing.position.z = -0.4;
    sbGroup.add(housing);

    // Clean top cap sitting strictly above housing
    const topCap = new THREE.Mesh(new THREE.BoxGeometry(sb.width + 2.0, 0.45, 1.1), bezelMat);
    topCap.position.set(0, sb.height / 2 + 0.825, -0.35);
    sbGroup.add(topCap);

    // LED matrix surface with aspect-preserved white SEFCiNFO logo
    const sbCanvas = document.createElement('canvas');
    sbCanvas.width = 1024;
    sbCanvas.height = Math.max(256, Math.round(1024 * (sb.height / sb.width)));
    const sctx = sbCanvas.getContext('2d');
    const drawSbBackground = () => {
        sctx.fillStyle = '#0b1530';
        sctx.fillRect(0, 0, sbCanvas.width, sbCanvas.height);
        sctx.strokeStyle = '#2b3c66';
        sctx.lineWidth = 10;
        sctx.strokeRect(10, 10, sbCanvas.width - 20, sbCanvas.height - 20);
        sctx.strokeStyle = '#dfc69f';
        sctx.lineWidth = 3;
        sctx.strokeRect(24, 24, sbCanvas.width - 48, sbCanvas.height - 48);
        sctx.fillStyle = '#142347';
        for (let y = 36; y < sbCanvas.height - 36; y += 16) {
            for (let x = 36; x < sbCanvas.width - 36; x += 16) {
                sctx.fillRect(x, y, 7, 7);
            }
        }
    };
    drawSbBackground();

    const sbTex = new THREE.CanvasTexture(sbCanvas);
    sbTex.colorSpace = THREE.SRGBColorSpace;
    sbTex.anisotropy = 8;

    const sbLogoImg = new Image();
    sbLogoImg.onload = () => {
        drawSbBackground();
        const natW = sbLogoImg.naturalWidth || 906.943;
        const natH = sbLogoImg.naturalHeight || 110;
        const ratio = natW / natH;
        const maxW = sbCanvas.width * 0.84;
        const maxH = sbCanvas.height * 0.56;
        let drawW = maxW;
        let drawH = drawW / ratio;
        if (drawH > maxH) {
            drawH = maxH;
            drawW = drawH * ratio;
        }
        const tintCanvas = document.createElement('canvas');
        tintCanvas.width = Math.max(1, Math.round(drawW));
        tintCanvas.height = Math.max(1, Math.round(drawH));
        const tctx = tintCanvas.getContext('2d');
        tctx.drawImage(sbLogoImg, 0, 0, tintCanvas.width, tintCanvas.height);
        tctx.globalCompositeOperation = 'source-in';
        tctx.fillStyle = '#faf6f5';
        tctx.fillRect(0, 0, tintCanvas.width, tintCanvas.height);
        sctx.drawImage(
            tintCanvas,
            (sbCanvas.width - drawW) / 2,
            (sbCanvas.height - drawH) / 2,
            drawW,
            drawH
        );
        sbTex.needsUpdate = true;
    };
    sbLogoImg.src = new URL('./files/sefcinfo.svg', import.meta.url).href;
    const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(sb.width, sb.height),
        new THREE.MeshBasicMaterial({ map: sbTex })
    );
    screen.position.z = 0.04;
    sbGroup.add(screen);

    sbGroup.position.set(sb.x, sb.y, sb.z);
    sbGroup.lookAt(0, sb.y, 0);
    return sbGroup;
}

function createStandRailingsAndDetails(zones) {
    const group = new THREE.Group();
    const concreteGeoms = [];
    const steelGeoms = [];

    for (const z of zones) {
        const f = z.frontEdge;
        if (!f || f.length < 2) continue;
        const elev = Number(z.elevation) || 1.8;

        for (let i = 0; i < f.length - 1; i++) {
            const [x0, z0] = f[i];
            const [x1, z1] = f[i + 1];
            const segLen = Math.hypot(x1 - x0, z1 - z0);
            if (segLen < 0.2) continue;
            const ang = Math.atan2(x1 - x0, z1 - z0);
            const mx = (x0 + x1) / 2;
            const mz = (z0 + z1) / 2;

            // Concrete front safety parapet
            const wall = new THREE.BoxGeometry(0.16, 0.52, segLen + 0.04);
            wall.rotateY(ang);
            wall.translate(mx, elev + 0.08, mz);
            concreteGeoms.push(wall);

            // 3 horizontal silver pipe rails above concrete wall
            for (const railY of [elev + 0.48, elev + 0.72, elev + 0.96]) {
                const rail = new THREE.BoxGeometry(0.05, 0.05, segLen + 0.05);
                rail.rotateY(ang);
                rail.translate(mx, railY, mz);
                steelGeoms.push(rail);
            }

            // Vertical stanchion post at segment start
            const post = new THREE.BoxGeometry(0.05, 0.68, 0.05);
            post.translate(x0, elev + 0.62, z0);
            steelGeoms.push(post);
        }
    }

    group.add(new THREE.Mesh(
        mergeBufferGeometries(concreteGeoms),
        new THREE.MeshStandardMaterial({ color: 0xbec4cc, roughness: 0.85 })
    ));
    group.add(new THREE.Mesh(
        mergeBufferGeometries(steelGeoms),
        new THREE.MeshStandardMaterial({ color: 0xadb6c2, roughness: 0.35, metalness: 0.5 })
    ));

    const s7 = zones.find(z => z.id === 'S7');
    if (s7 && s7.frontEdge && s7.frontEdge.length >= 2) {
        const segCount = 24;
        const pts = [];
        for (let i = 0; i <= segCount; i++) {
            const t = 0.94 - (0.88 * i) / segCount;
            const [px, pz] = samplePolyline(s7.frontEdge, t);
            const r = Math.hypot(px, pz) || 1;
            pts.push([px - (px / r) * 0.18, pz - (pz / r) * 0.18]);
        }
        const cumLen = [0];
        for (let i = 1; i < pts.length; i++) {
            cumLen.push(cumLen[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
        }
        const arcLen = cumLen[cumLen.length - 1] || 14;
        const bannerH = arcLen / (1024 / 138);
        const yTop = (Number(s7.elevation) || 2.0) + 0.96;
        const yBot = yTop - bannerH;

        const posArr = [];
        const uvArr = [];
        const uMin = 0.012;
        const uMax = 0.988;
        const vMin = 0.06;
        const vMax = 0.94;
        for (let i = 0; i < segCount; i++) {
            const [x0, z0] = pts[i];
            const [x1, z1] = pts[i + 1];
            const u0 = uMin + (uMax - uMin) * (cumLen[i] / arcLen);
            const u1 = uMin + (uMax - uMin) * (cumLen[i + 1] / arcLen);
            posArr.push(
                x0, yBot, z0, x1, yBot, z1, x1, yTop, z1,
                x0, yBot, z0, x1, yTop, z1, x0, yTop, z0
            );
            uvArr.push(
                u0, vMin, u1, vMin, u1, vMax,
                u0, vMin, u1, vMax, u0, vMax
            );
        }

        const bannerGeo = new THREE.BufferGeometry();
        bannerGeo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
        bannerGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
        bannerGeo.computeVertexNormals();

        const bannerTex = new THREE.TextureLoader().load(new URL('./files/seats3d/s7_banner.jpg', import.meta.url).href);
        bannerTex.colorSpace = THREE.SRGBColorSpace;
        bannerTex.anisotropy = 8;

        const bannerFront = new THREE.Mesh(
            bannerGeo,
            new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.72, metalness: 0.02, side: THREE.FrontSide })
        );
        const bannerBack = new THREE.Mesh(
            bannerGeo,
            new THREE.MeshStandardMaterial({ color: 0x0b1d54, roughness: 0.85, side: THREE.BackSide })
        );
        group.add(bannerFront, bannerBack);
    }

    const wTunnel = new THREE.Mesh(
        new THREE.BoxGeometry(5.5, 3.0, 2.2),
        new THREE.MeshStandardMaterial({ color: 0x0e1d4a, roughness: 0.75 })
    );
    wTunnel.position.set(0, 1.5, 48.3);
    group.add(wTunnel);

    return group;
}

function createExteriorAndSkyline() {
    const group = new THREE.Group();

    // Stadium Elliptical Concrete Outer Facade & Windows (based on mokdong.png)
    const rx = 114;
    const rz = 80;
    const segs = 64;

    const wallCanvas = document.createElement('canvas');
    wallCanvas.width = 1024;
    wallCanvas.height = 128;
    const wctx = wallCanvas.getContext('2d');
    wctx.fillStyle = '#d3d7dd';
    wctx.fillRect(0, 0, 1024, 128);
    wctx.fillStyle = '#b4bac3';
    wctx.fillRect(0, 0, 1024, 14);
    wctx.fillRect(0, 112, 1024, 16);
    // Regular square stadium facade windows
    wctx.fillStyle = '#2d3748';
    for (let x = 16; x < 1024; x += 42) {
        wctx.fillRect(x, 40, 22, 32);
    }
    const wallTex = new THREE.CanvasTexture(wallCanvas);
    wallTex.wrapS = THREE.RepeatWrapping;
    wallTex.repeat.set(16, 1);
    wallTex.colorSpace = THREE.SRGBColorSpace;

    const wallPts = [];
    for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        wallPts.push([Math.cos(a) * rx, Math.sin(a) * rz]);
    }

    // Build elliptical wall ring + piloti columns
    const pilotiGeoms = [];
    const flagPoleGeoms = [];
    for (let i = 0; i < segs; i++) {
        const [x0, z0] = wallPts[i];
        const [x1, z1] = wallPts[i + 1];
        const mx = (x0 + x1) / 2;
        const mz = (z0 + z1) / 2;
        const segL = Math.hypot(x1 - x0, z1 - z0);
        const ang = Math.atan2(x1 - x0, z1 - z0);

        const wallH = (mz > 42 && Math.abs(mx) < 56)
            ? 15.3
            : (mz < -38 && Math.abs(mx) < 68)
                ? 14.9
                : (Math.abs(mz) > 33)
                    ? 8.9
                    : 7.4;
        const segMesh = new THREE.Mesh(
            new THREE.BoxGeometry(1.4, wallH, segL + 0.15),
            new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.85 })
        );
        segMesh.position.set(mx, wallH / 2, mz);
        segMesh.rotation.y = ang;
        group.add(segMesh);

        // Exterior piloti buttress column
        const col = new THREE.BoxGeometry(0.95, wallH + 0.3, 1.35);
        col.rotateY(ang);
        col.translate(x0 * 1.008, wallH / 2, z0 * 1.008);
        pilotiGeoms.push(col);

        // Upper bowl flagpoles around E / N / S roof line (excluding scoreboard center)
        if (!(mz > 36 && Math.abs(mx) < 64) && !(mx > 100 && Math.abs(mz) < 18) && i % 2 === 0) {
            const fp = new THREE.CylinderGeometry(0.05, 0.08, 4.2, 6);
            fp.translate(mx, wallH + 2.1, mz);
            flagPoleGeoms.push(fp);
        }
    }

    group.add(new THREE.Mesh(
        mergeBufferGeometries(pilotiGeoms),
        new THREE.MeshStandardMaterial({ color: 0xc2c7cf, roughness: 0.85 })
    ));
    group.add(new THREE.Mesh(
        mergeBufferGeometries(flagPoleGeoms),
        new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.4 })
    ));

    // Surrounding Mokdong Park Trees (InstancedMesh)
    const treeCount = 68;
    const crownGeo = new THREE.IcosahedronGeometry(3.4, 1);
    const trunkGeo = new THREE.CylinderGeometry(0.35, 0.48, 3.2, 6);
    const crownMesh = new THREE.InstancedMesh(
        crownGeo,
        new THREE.MeshStandardMaterial({ color: 0x3f6b3c, roughness: 0.92 }),
        treeCount
    );
    const trunkMesh = new THREE.InstancedMesh(
        trunkGeo,
        new THREE.MeshStandardMaterial({ color: 0x5c4738, roughness: 0.95 }),
        treeCount
    );
    const dummy = new THREE.Object3D();
    for (let i = 0; i < treeCount; i++) {
        const a = (i / treeCount) * Math.PI * 2;
        const rOff = 14 + ((i * 7) % 10);
        const tx = Math.cos(a) * (rx + rOff);
        const tz = Math.sin(a) * (rz + rOff);
        const sc = 0.8 + ((i * 11) % 5) * 0.14;
        dummy.position.set(tx, 1.6 * sc, tz);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        trunkMesh.setMatrixAt(i, dummy.matrix);

        dummy.position.set(tx, 4.2 * sc, tz);
        dummy.scale.set(sc * 1.1, sc * 0.95, sc * 1.1);
        dummy.updateMatrix();
        crownMesh.setMatrixAt(i, dummy.matrix);
    }
    crownMesh.instanceMatrix.needsUpdate = true;
    trunkMesh.instanceMatrix.needsUpdate = true;
    group.add(trunkMesh, crownMesh);

    // Distant Mokdong Skyline (Hyperion towers behind W stand, apartment blocks behind E/N/S)
    const bldgMat = new THREE.MeshStandardMaterial({ color: 0xb7c0cc, roughness: 0.85 });
    const glassTowerMat = new THREE.MeshStandardMaterial({ color: 0x9ab0c6, roughness: 0.4, metalness: 0.3 });
    const bldgGeoms = [];
    const towerGeoms = [];

    // Hyperion & high-rise landmarks behind W stand (visible in mokdong_E13_6_26.jpg & mokdong_n3_10_7.jpeg)
    const towers = [
        [-58, 175, 22, 92, 22],
        [-30, 182, 20, 78, 20],
        [4, 178, 22, 66, 20],
        [45, 195, 18, 54, 18],
    ];
    for (const [bx, bz, bw, bh, bd] of towers) {
        const g = new THREE.BoxGeometry(bw, bh, bd);
        g.translate(bx, bh / 2, bz);
        towerGeoms.push(g);
    }

    // Mokdong New Town apartment blocks ring
    for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        if (Math.sin(a) > 0.65 && Math.cos(a) > -0.5 && Math.cos(a) < 0.5) continue; // Keep tower gap
        const dist = 175 + (i % 3) * 28;
        const bx = Math.cos(a) * (dist * 1.2);
        const bz = Math.sin(a) * dist;
        const bh = 28 + (i % 5) * 9;
        const bw = 26 + (i % 3) * 8;
        const bd = 12;
        const g = new THREE.BoxGeometry(bw, bh, bd);
        g.rotateY(a + Math.PI / 2);
        g.translate(bx, bh / 2, bz);
        bldgGeoms.push(g);
    }

    group.add(new THREE.Mesh(mergeBufferGeometries(towerGeoms), glassTowerMat));
    group.add(new THREE.Mesh(mergeBufferGeometries(bldgGeoms), bldgMat));

    return group;
}

function createZoneLabelSprite(text, colorHex, subLabel = '') {
    const canvas = document.createElement('canvas');
    const cw = subLabel ? 280 : 224;
    const ch = subLabel ? 124 : 112;
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = 'rgba(250, 246, 245, 0.94)';
    ctx.strokeStyle = colorHex || '#000060';
    ctx.lineWidth = 6;

    const r = 28;
    ctx.beginPath();
    ctx.moveTo(r + 8, 8);
    ctx.lineTo(cw - 8 - r, 8);
    ctx.quadraticCurveTo(cw - 8, 8, cw - 8, 8 + r);
    ctx.lineTo(cw - 8, ch - 8 - r);
    ctx.quadraticCurveTo(cw - 8, ch - 8, cw - 8 - r, ch - 8);
    ctx.lineTo(8 + r, ch - 8);
    ctx.quadraticCurveTo(8, ch - 8, 8, ch - 8 - r);
    ctx.lineTo(8, 8 + r);
    ctx.quadraticCurveTo(8, 8, 8 + r, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#000060';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (subLabel) {
        ctx.font = '900 44px "Paperlogy", sans-serif';
        ctx.fillText(text, cw / 2, 44);
        ctx.font = '700 26px "Paperlogy", sans-serif';
        ctx.fillText(`(${subLabel})`, cw / 2, 88);
    } else {
        ctx.font = '900 58px "Paperlogy", sans-serif';
        ctx.fillText(text, cw / 2, 58);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        sizeAttenuation: false,
        depthTest: false,
        fog: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(subLabel ? 0.072 : 0.058, subLabel ? 0.032 : 0.029, 1);
    sprite.renderOrder = 20;
    return sprite;
}

function buildZoneDeckGeometry(zone) {
    const f = zone.frontEdge;
    const b = zone.backEdge;
    const n = Math.min(f.length, b.length);
    const rowCount = Math.max(1, (zone.rows || []).length);
    const elev = Number(zone.elevation) || 2.0;
    const rise = Number(zone.rowRise) || 0.30;
    const isTapered = Boolean(zone.tapered && zone.rowTread);
    const rowTread = Number(zone.rowTread) || 0.78;
    const yBase = 0;

    const verts = [];
    const addTri = (a, c, d) => {
        verts.push(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]);
    };
    const lerpPt = (pA, pB, t) => [pA[0] + (pB[0] - pA[0]) * t, pA[1] + (pB[1] - pA[1]) * t];
    const depths = f.map((pt, i) => Math.hypot(b[i][0] - pt[0], b[i][1] - pt[1]));

    const stepParams = (sliceIdx, r) => {
        const d = depths[sliceIdx];
        if (!isTapered) {
            return {
                t0: r / rowCount,
                t1: (r + 1) / rowCount,
                y: elev + r * rise,
                yPrev: r === 0 ? yBase : elev + (r - 1) * rise,
            };
        }
        const safeD = Math.max(0.1, d);
        const maxSteps = Math.max(0, Math.floor((d - 0.15) / rowTread));
        const clampedR = Math.min(r, maxSteps);
        const clampedPrev = Math.min(Math.max(0, r - 1), maxSteps);
        return {
            t0: Math.min(1, (r * rowTread) / safeD),
            t1: Math.min(1, ((r + 1) * rowTread) / safeD),
            y: elev + clampedR * rise,
            yPrev: r === 0 ? yBase : elev + clampedPrev * rise,
        };
    };

    for (let i = 0; i < n - 1; i++) {
        // Stepped concrete tread & riser per row
        for (let r = 0; r < rowCount; r++) {
            const sp0 = stepParams(i, r);
            const sp1 = stepParams(i + 1, r);

            const f0XZ = lerpPt(f[i], b[i], sp0.t0);
            const f1XZ = lerpPt(f[i + 1], b[i + 1], sp1.t0);
            const b0XZ = lerpPt(f[i], b[i], sp0.t1);
            const b1XZ = lerpPt(f[i + 1], b[i + 1], sp1.t1);

            const pF0 = [f0XZ[0], sp0.y, f0XZ[1]];
            const pF1 = [f1XZ[0], sp1.y, f1XZ[1]];
            const pB0 = [b0XZ[0], sp0.y, b0XZ[1]];
            const pB1 = [b1XZ[0], sp1.y, b1XZ[1]];

            // Flat tread
            addTri(pF0, pB0, pB1);
            addTri(pF0, pB1, pF1);

            // Vertical riser from previous step
            const pP0 = [f0XZ[0], sp0.yPrev, f0XZ[1]];
            const pP1 = [f1XZ[0], sp1.yPrev, f1XZ[1]];
            addTri(pP0, pF0, pF1);
            addTri(pP0, pF1, pP1);
        }

        // Back wall skirt down to yBase
        const last0 = stepParams(i, rowCount - 1);
        const last1 = stepParams(i + 1, rowCount - 1);
        const topB0 = [b[i][0], last0.y, b[i][1]];
        const topB1 = [b[i + 1][0], last1.y, b[i + 1][1]];
        const botB0 = [b[i][0], yBase, b[i][1]];
        const botB1 = [b[i + 1][0], yBase, b[i + 1][1]];
        addTri(topB0, botB0, botB1);
        addTri(topB0, botB1, topB1);
    }

    // Stepped side caps at start and end edges
    for (let r = 0; r < rowCount; r++) {
        const s0 = stepParams(0, r);
        const a0 = lerpPt(f[0], b[0], s0.t0);
        const a1 = lerpPt(f[0], b[0], s0.t1);
        addTri([a0[0], yBase, a0[1]], [a1[0], yBase, a1[1]], [a1[0], s0.y, a1[1]]);
        addTri([a0[0], yBase, a0[1]], [a1[0], s0.y, a1[1]], [a0[0], s0.y, a0[1]]);

        const last = n - 1;
        const sE = stepParams(last, r);
        const e0 = lerpPt(f[last], b[last], sE.t0);
        const e1 = lerpPt(f[last], b[last], sE.t1);
        addTri([e0[0], yBase, e0[1]], [e1[0], sE.y, e1[1]], [e1[0], yBase, e1[1]]);
        addTri([e0[0], yBase, e0[1]], [e0[0], sE.y, e0[1]], [e1[0], sE.y, e1[1]]);
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geom.computeVertexNormals();
    return geom;
}

function getRealisticSeatColor(zone, rowIdx, colIdx) {
    // Architectural light/medium gray seats across Mokdong; navy for W premium/VIP; dark charcoal for S supporter zone
    const c = new THREE.Color();
    if (zone.open === false) {
        c.set('#757c85');
    } else if (zone.id === 'W3' || zone.id === 'W4') {
        c.set('#20335f');
    } else if (zone.stand === 'S' && zone.seatType?.includes('응원')) {
        c.set('#555b65');
    } else {
        c.set('#969ea8');
    }
    // Subtle realistic variation per seat so rows read crisp
    const jitter = (((rowIdx * 13 + colIdx * 7) % 9) - 4) * 0.008;
    c.offsetHSL(0, 0, jitter);
    return c;
}

/**
 * Builds continuous 1F-to-2F concourse walkways and solid retaining walls for tier-2 zones.
 */
function createConcourseWalkways(zones) {
    const group = new THREE.Group();
    const deckVerts = [];
    const wallVerts = [];
    const pushTri = (arr, a, b, c) => {
        arr.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    };

    for (const z of zones) {
        if (z.tier !== 2 || !z.frontEdge || !z.backEdge) continue;
        const f = z.frontEdge;
        const b = z.backEdge;
        const n = Math.min(f.length, b.length);
        if (n < 2) continue;

        const elev = Number(z.elevation) || 7.7;
        const walkY = elev - 0.35;
        const extF = f.map(pt => [pt[0], pt[1]]);
        const t0x = extF[1][0] - extF[0][0];
        const t0z = extF[1][1] - extF[0][1];
        const len0 = Math.hypot(t0x, t0z) || 1;
        extF[0][0] -= (t0x / len0) * 0.85;
        extF[0][1] -= (t0z / len0) * 0.85;

        const t1x = extF[n - 1][0] - extF[n - 2][0];
        const t1z = extF[n - 1][1] - extF[n - 2][1];
        const len1 = Math.hypot(t1x, t1z) || 1;
        extF[n - 1][0] += (t1x / len1) * 0.85;
        extF[n - 1][1] += (t1z / len1) * 0.85;

        const innerPts = [];
        const outerPts = [];
        for (let i = 0; i < n; i++) {
            const dx = f[i][0] - b[i][0];
            const dz = f[i][1] - b[i][1];
            const dLen = Math.hypot(dx, dz) || 1;
            const ix = dx / dLen;
            const iz = dz / dLen;
            innerPts.push([extF[i][0] + ix * 1.45, extF[i][1] + iz * 1.45]);
            outerPts.push([extF[i][0] - ix * 0.50, extF[i][1] - iz * 0.50]);
        }

        for (let i = 0; i < n - 1; i++) {
            const in0 = [innerPts[i][0], walkY, innerPts[i][1]];
            const in1 = [innerPts[i + 1][0], walkY, innerPts[i + 1][1]];
            const out0 = [outerPts[i][0], walkY, outerPts[i][1]];
            const out1 = [outerPts[i + 1][0], walkY, outerPts[i + 1][1]];
            pushTri(deckVerts, in0, out0, out1);
            pushTri(deckVerts, in0, out1, in1);

            const base0 = [innerPts[i][0], 0, innerPts[i][1]];
            const base1 = [innerPts[i + 1][0], 0, innerPts[i + 1][1]];
            pushTri(wallVerts, base0, in0, in1);
            pushTri(wallVerts, base0, in1, base1);
        }
    }

    if (deckVerts.length > 0) {
        const deckGeo = new THREE.BufferGeometry();
        deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(deckVerts, 3));
        deckGeo.computeVertexNormals();
        group.add(new THREE.Mesh(
            deckGeo,
            new THREE.MeshStandardMaterial({ color: 0xb8c0ca, roughness: 0.9, side: THREE.DoubleSide })
        ));
    }
    if (wallVerts.length > 0) {
        const wallGeo = new THREE.BufferGeometry();
        wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallVerts, 3));
        wallGeo.computeVertexNormals();
        group.add(new THREE.Mesh(
            wallGeo,
            new THREE.MeshStandardMaterial({ color: 0xc2c7cf, roughness: 0.88, side: THREE.DoubleSide })
        ));
    }
    return group;
}

function addMeshFromVerts(group, verts, materialOpts) {
    if (!verts.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.computeVertexNormals();
    group.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial(materialOpts)));
}

/**
 * Bridges radial inter-zone gaps within each tier so no empty cliff gaps remain between adjacent zones.
 */
function createZoneAisleBridges(zones) {
    const group = new THREE.Group();
    const deckVerts = [];
    const wallVerts = [];
    const pushTri = (arr, a, b, c) => {
        arr.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    };

    for (const tier of [1, 2]) {
        const edges = [];
        for (const z of zones) {
            if (z.tier !== tier || !z.frontEdge?.length || !z.backEdge?.length) continue;
            const elev = Number(z.elevation) || (tier === 2 ? 7.7 : 2.0);
            const rowCount = Math.max(1, (z.rows || []).length);
            const rowRise = Number(z.rowRise) || 0.30;
            const topY = elev + Math.max(0, rowCount - 1) * rowRise;
            edges.push({ zoneId: z.id, side: 'start', f: z.frontEdge[0], b: z.backEdge[0], elev, topY, rowCount });
            edges.push({ zoneId: z.id, side: 'end', f: z.frontEdge[z.frontEdge.length - 1], b: z.backEdge[z.backEdge.length - 1], elev, topY, rowCount });
        }

        const seen = new Set();
        for (let i = 0; i < edges.length; i++) {
            const a = edges[i];
            let best = null;
            let bestDist = Infinity;
            for (let j = 0; j < edges.length; j++) {
                if (i === j || edges[j].zoneId === a.zoneId) continue;
                const b = edges[j];
                const df = Math.hypot(a.f[0] - b.f[0], a.f[1] - b.f[1]);
                const db = Math.hypot(a.b[0] - b.b[0], a.b[1] - b.b[1]);
                const avgDist = (df + db) * 0.5;
                if (avgDist < bestDist) {
                    bestDist = avgDist;
                    best = b;
                }
            }
            if (!best || bestDist >= 8.5) continue;

            const kA = `${a.zoneId}:${a.side}`;
            const kB = `${best.zoneId}:${best.side}`;
            const pairKey = kA < kB ? `${kA}|${kB}` : `${kB}|${kA}`;
            if (seen.has(pairKey)) continue;
            seen.add(pairKey);

            const steps = Math.max(8, Math.round((a.rowCount + best.rowCount) * 0.5));
            for (let s = 0; s < steps; s++) {
                const t0 = s / steps;
                const t1 = (s + 1) / steps;
                const pA0 = [a.f[0] + (a.b[0] - a.f[0]) * t0, a.elev + (a.topY - a.elev) * t0, a.f[1] + (a.b[1] - a.f[1]) * t0];
                const pA1 = [a.f[0] + (a.b[0] - a.f[0]) * t1, a.elev + (a.topY - a.elev) * t1, a.f[1] + (a.b[1] - a.f[1]) * t1];
                const pB0 = [best.f[0] + (best.b[0] - best.f[0]) * t0, best.elev + (best.topY - best.elev) * t0, best.f[1] + (best.b[1] - best.f[1]) * t0];
                const pB1 = [best.f[0] + (best.b[0] - best.f[0]) * t1, best.elev + (best.topY - best.elev) * t1, best.f[1] + (best.b[1] - best.f[1]) * t1];
                pushTri(deckVerts, pA0, pA1, pB1);
                pushTri(deckVerts, pA0, pB1, pB0);
            }

            const afBot = [a.f[0], 0, a.f[1]];
            const afTop = [a.f[0], a.elev, a.f[1]];
            const bfTop = [best.f[0], best.elev, best.f[1]];
            const bfBot = [best.f[0], 0, best.f[1]];
            pushTri(wallVerts, afBot, afTop, bfTop);
            pushTri(wallVerts, afBot, bfTop, bfBot);

            const abBot = [a.b[0], 0, a.b[1]];
            const abTop = [a.b[0], a.topY, a.b[1]];
            const bbTop = [best.b[0], best.topY, best.b[1]];
            const bbBot = [best.b[0], 0, best.b[1]];
            pushTri(wallVerts, abBot, abTop, bbTop);
            pushTri(wallVerts, abBot, bbTop, bbBot);
        }
    }

    addMeshFromVerts(group, deckVerts, { color: 0xb4bcc6, roughness: 0.9, side: THREE.DoubleSide });
    addMeshFromVerts(group, wallVerts, { color: 0xc2c7cf, roughness: 0.88, side: THREE.DoubleSide });
    return group;
}

/**
 * Computes direct neighbor zone IDs (self + side neighbors within tier + front/back across tiers).
 */
function buildZoneNeighbors(zones) {
    const neighbors = new Map();
    for (const z of zones) {
        neighbors.set(z.id, new Set([z.id]));
    }

    for (const tier of [1, 2]) {
        const edges = [];
        for (const z of zones) {
            if (z.tier !== tier || !z.frontEdge?.length || !z.backEdge?.length) continue;
            edges.push({ zoneId: z.id, f: z.frontEdge[0], b: z.backEdge[0] });
            edges.push({ zoneId: z.id, f: z.frontEdge[z.frontEdge.length - 1], b: z.backEdge[z.backEdge.length - 1] });
        }
        for (let i = 0; i < edges.length; i++) {
            const a = edges[i];
            let best = null;
            let bestDist = Infinity;
            for (let j = 0; j < edges.length; j++) {
                if (i === j || edges[j].zoneId === a.zoneId) continue;
                const b = edges[j];
                const avgDist = (
                    Math.hypot(a.f[0] - b.f[0], a.f[1] - b.f[1]) +
                    Math.hypot(a.b[0] - b.b[0], a.b[1] - b.b[1])
                ) * 0.5;
                if (avgDist < bestDist) {
                    bestDist = avgDist;
                    best = b;
                }
            }
            if (best && bestDist < 8.5) {
                neighbors.get(a.zoneId)?.add(best.zoneId);
                neighbors.get(best.zoneId)?.add(a.zoneId);
            }
        }
    }

    const tier1 = zones.filter(z => z.tier === 1 && z.backEdge?.length);
    const tier2 = zones.filter(z => z.tier === 2 && z.frontEdge?.length);
    for (const z1 of tier1) {
        for (const z2 of tier2) {
            let minDist = Infinity;
            for (const p of z1.backEdge) {
                for (const q of z2.frontEdge) {
                    const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
                    if (d < minDist) minDist = d;
                }
            }
            if (minDist < 1.9) {
                neighbors.get(z1.id)?.add(z2.id);
                neighbors.get(z2.id)?.add(z1.id);
            }
        }
    }

    return neighbors;
}

/**
 * Builds or rebuilds the realistic 3D stadium world, zones, seats, and tables inside a root Group.
 */
export function buildStadiumWorld(stadiumData, options = {}) {
    const {
        photoMap = new Map(),
        highlightPhotos = false,
        selectedZoneId = null,
        colorMode = 'realistic',
    } = options;

    const root = new THREE.Group();

    // Sky dome + distant ground plane
    root.add(createSkyDome());

    const groundGeo = new THREE.PlaneGeometry(1100, 1100);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.96 });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.position.y = -0.04;
    root.add(ground);

    // Stadium bowl floor (track + urethane apron + concourse) + Pitch + Goals + Fieldside
    const pitchL = stadiumData.pitch?.length || 105;
    const pitchW = stadiumData.pitch?.width || 68;
    if (stadiumData.track?.enabled) {
        root.add(createBowlFloorMesh(pitchL, pitchW, stadiumData.track));
    }

    const { tex, apronW, apronH } = createPitchTexture(pitchL, pitchW);
    const pitchGeo = new THREE.PlaneGeometry(apronW, apronH);
    pitchGeo.rotateX(-Math.PI / 2);
    const pitchMesh = new THREE.Mesh(
        pitchGeo,
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88 })
    );
    pitchMesh.position.y = 0.025;
    root.add(pitchMesh);

    const netTex = createGoalNetTexture();
    root.add(createGoalMesh(-pitchL / 2, netTex));
    root.add(createGoalMesh(pitchL / 2, netTex));
    root.add(createFieldsideDetails(pitchL, pitchW));

    // Roofs, Floodlights, Scoreboard
    const roofGroups = [];
    for (const roof of stadiumData.structures?.roofs || []) {
        const builtRoof = createMokdongRoof(roof);
        roofGroups.push(builtRoof);
        root.add(builtRoof.group);
    }
    for (const fl of stadiumData.structures?.floodlights || []) {
        root.add(createFloodlightTower(fl));
    }
    if (stadiumData.structures?.scoreboard) {
        root.add(createMokdongScoreboard(stadiumData.structures.scoreboard));
    }

    // Zones + Exterior + Railings
    const zones = stadiumData.zones || [];
    root.add(createStandRailingsAndDetails(zones));
    root.add(createConcourseWalkways(zones));
    root.add(createZoneAisleBridges(zones));
    root.add(createExteriorAndSkyline());

    const zoneMeshes = [];
    const zoneMap = new Map();
    const zoneLabelSprites = [];

    let totalSeatInstances = 0;
    let totalTableInstances = 0;
    for (const z of zones) {
        for (const r of z.rows || []) {
            for (const s of r.seats || []) {
                if (s !== null && s !== undefined && s !== '') {
                    totalSeatInstances++;
                    if (z.isTable) totalTableInstances++;
                }
            }
        }
    }

    for (const z of zones) {
        const isSel = selectedZoneId === z.id;
        const deckGeo = buildZoneDeckGeometry(z);
        const concreteCol = new THREE.Color('#c7ccd3');
        const zoneTint = new THREE.Color(z.color || '#122b63');
        const zoneDeckColor = zoneTint.clone().lerp(new THREE.Color('#dfe4ea'), 0.58);
        const deckColor = colorMode === 'zone' ? zoneDeckColor : concreteCol;

        const deckMat = new THREE.MeshStandardMaterial({
            color: deckColor,
            emissive: isSel ? new THREE.Color('#dfc69f') : new THREE.Color(0x000000),
            emissiveIntensity: isSel ? 0.35 : 0,
            roughness: 0.88,
            side: THREE.DoubleSide,
        });
        const deckMesh = new THREE.Mesh(deckGeo, deckMat);
        deckMesh.userData = {
            zoneId: z.id,
            baseColor: deckMat.color.clone(),
            realisticDeckColor: concreteCol.clone(),
            zoneDeckColor,
        };
        root.add(deckMesh);
        zoneMeshes.push(deckMesh);

        const midRow = Math.floor((z.rows?.length || 1) / 2);
        const midColCount = z.rows?.[midRow]?.seats?.length || 1;
        const centerPos = interpolateSeatPosition(z, midRow, z.rows?.length || 1, Math.floor(midColCount / 2), midColCount);
        const topY = (Number(z.elevation) || 2.0) + (z.rows?.length || 1) * (Number(z.rowRise) || 0.30);

        const sprite = createZoneLabelSprite(z.id, z.color, getZoneSubLabel(z.id));
        sprite.position.set(centerPos.x, topY + 2.4, centerPos.z);
        sprite.visible = colorMode === 'zone';
        root.add(sprite);
        zoneLabelSprites.push(sprite);

        zoneMap.set(z.id, { zone: z, deckMesh, centerPos, topY, sprite });
    }

    // Build InstancedMesh for seats & separate InstancedMesh for black table desks
    const seatGeo = createSeatGeometry(false);
    const seatMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.52,
        metalness: 0.08,
    });
    const seatMesh = new THREE.InstancedMesh(seatGeo, seatMat, Math.max(1, totalSeatInstances));
    seatMesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);

    const tableGeo = createPairTableGeometry();
    const tableMat = new THREE.MeshStandardMaterial({
        color: 0x1b2028,
        roughness: 0.38,
        metalness: 0.18,
    });
    const tableMesh = totalTableInstances > 0
        ? new THREE.InstancedMesh(tableGeo, tableMat, totalTableInstances)
        : null;
    if (tableMesh) tableMesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);

    const seatRecords = new Array(totalSeatInstances);
    const seatGridMap = new Map();
    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();
    let idx = 0;
    let tIdx = 0;

    for (const z of zones) {
        const rows = z.rows || [];
        const rowCount = rows.length;
        const zoneColor = new THREE.Color(z.color || '#122b63');
        if (z.open === false) {
            zoneColor.lerp(new THREE.Color('#999999'), 0.4);
        }

        const rMap = new Map();
        seatGridMap.set(z.id, rMap);

        for (let rIdx = 0; rIdx < rowCount; rIdx++) {
            const row = rows[rIdx];
            const seatsArr = row.seats || [];
            const colCount = seatsArr.length;
            const cMap = new Map();
            rMap.set(rIdx, cMap);
            const rowTablePositions = [];

            for (let cIdx = 0; cIdx < colCount; cIdx++) {
                const seatNum = seatsArr[cIdx];
                if (seatNum === null || seatNum === undefined || seatNum === '') {
                    rowTablePositions.push(null);
                    continue;
                }

                const { x, y, z: wz, yaw } = interpolateSeatPosition(z, rIdx, rowCount, cIdx, colCount);
                dummy.position.set(x, y, wz);
                dummy.rotation.set(0, yaw, 0);
                dummy.scale.setScalar(z.isTable ? 1.04 : 1.0);
                dummy.updateMatrix();
                seatMesh.setMatrixAt(idx, dummy.matrix);

                rowTablePositions.push({ x, y, z: wz, yaw });

                const photoKey = `${z.id}:${row.label}:${seatNum}`;
                const photoFile = photoMap.get(photoKey) || null;

                if (highlightPhotos && photoFile) {
                    tmpColor.set('#dfc69f');
                } else if (highlightPhotos && !photoFile) {
                    tmpColor.set('#cfd5dd');
                } else if (colorMode === 'zone') {
                    tmpColor.copy(zoneColor);
                } else {
                    tmpColor.copy(getRealisticSeatColor(z, rIdx, cIdx));
                }
                seatMesh.setColorAt(idx, tmpColor);

                seatRecords[idx] = {
                    instanceId: idx,
                    zoneId: z.id,
                    zone: z,
                    rowIdx: rIdx,
                    rowLabel: String(row.label),
                    colIdx: cIdx,
                    seatNum: String(seatNum),
                    x,
                    y,
                    z: wz,
                    yaw,
                    photoFile,
                };
                cMap.set(cIdx, idx);
                idx++;
            }

            // Place 1 shared 2-seat black table per consecutive seat pair (matching mokdong_W5_3_12.jpg)
            if (z.isTable && tableMesh) {
                let c = 0;
                while (c < rowTablePositions.length) {
                    const pA = rowTablePositions[c];
                    if (!pA) { c++; continue; }
                    const pB = rowTablePositions[c + 1];
                    if (pB) {
                        dummy.position.set((pA.x + pB.x) / 2, pA.y, (pA.z + pB.z) / 2);
                        dummy.rotation.set(0, (pA.yaw + pB.yaw) / 2, 0);
                        dummy.scale.set(1.0, 1.0, 1.0);
                        dummy.updateMatrix();
                        tableMesh.setMatrixAt(tIdx++, dummy.matrix);
                        c += 2;
                    } else {
                        dummy.position.set(pA.x, pA.y, pA.z);
                        dummy.rotation.set(0, pA.yaw, 0);
                        dummy.scale.set(0.54, 1.0, 1.0);
                        dummy.updateMatrix();
                        tableMesh.setMatrixAt(tIdx++, dummy.matrix);
                        c += 1;
                    }
                }
            }
        }
    }

    seatMesh.count = idx;
    seatMesh.instanceMatrix.needsUpdate = true;
    if (seatMesh.instanceColor) seatMesh.instanceColor.needsUpdate = true;
    seatMesh.computeBoundingSphere();
    root.add(seatMesh);

    if (tableMesh) {
        tableMesh.count = tIdx;
        tableMesh.instanceMatrix.needsUpdate = true;
        tableMesh.computeBoundingSphere();
        root.add(tableMesh);
    }

    const zoneNeighbors = buildZoneNeighbors(zones);

    return {
        root,
        zoneMeshes,
        zoneMap,
        zoneLabelSprites,
        seatMesh,
        tableMesh,
        seatRecords,
        seatGridMap,
        roofGroups,
        zoneNeighbors,
    };
}

function buildPhotoIndex(firebaseSeatsStadium) {
    const photoMap = new Map();
    const zonePhotoCount = new Map();
    if (!firebaseSeatsStadium || typeof firebaseSeatsStadium !== 'object') {
        return { photoMap, zonePhotoCount };
    }

    for (const [zoneId, zoneObj] of Object.entries(firebaseSeatsStadium)) {
        if (!zoneObj || zoneId === 'fnb') continue;
        let zCount = 0;
        for (const [rowKey, rowVal] of Object.entries(zoneObj)) {
            if (rowKey === 'table' || !rowVal || typeof rowVal !== 'object') continue;
            for (const [seatKey, file] of Object.entries(rowVal)) {
                if (typeof file === 'string' && file.trim()) {
                    photoMap.set(`${zoneId}:${rowKey}:${seatKey}`, file.trim());
                    zCount++;
                }
            }
        }
        zonePhotoCount.set(zoneId, zCount);
    }
    return { photoMap, zonePhotoCount };
}

function showLoadErrorFallback(message) {
    const loading = document.getElementById('seat3dLoading');
    if (loading) {
        loading.innerHTML = `
            <p class="seatLoadingText">${message}</p>
            <a href="/stadium" class="seatBtn seatBtnPrimary">직관 가이드로 돌아가기</a>
        `;
    }
}

async function initViewer() {
    if (typeof window.beforeLoading === 'function') {
        window.beforeLoading();
    }

    const canvas = document.getElementById('stadiumCanvas');
    const stageEl = document.getElementById('stadium3d');
    if (!canvas || !stageEl) return;

    const params = new URLSearchParams(window.location.search);
    const stadiumId = document.body.dataset.stadium || params.get('stadium') || 'mokdong';

    let stadiumData;
    let firebaseSeats = {};
    try {
        const [jsonRes, seatsData] = await Promise.all([
            fetch(`../files/seats3d/${encodeURIComponent(stadiumId)}.json`).then(r => {
                if (!r.ok) throw new Error(`HTTP ${r.status}`);
                return r.json();
            }),
            loadData(`seats/${stadiumId}`).catch(() => ({})),
        ]);
        stadiumData = jsonRes;
        firebaseSeats = seatsData || {};
    } catch (err) {
        console.error('3D 좌석 데이터 로드 실패:', err);
        showLoadErrorFallback('3D 좌석 데이터를 불러오지 못했습니다.');
        if (typeof window.afterLoading === 'function') window.afterLoading();
        return;
    }

    const { photoMap } = buildPhotoIndex(firebaseSeats);

    let renderer;
    try {
        renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    } catch (e) {
        showLoadErrorFallback('이 브라우저에서는 WebGL 3D 뷰어를 실행할 수 없습니다.');
        if (typeof window.afterLoading === 'function') window.afterLoading();
        return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#d8e4f0');
    scene.fog = new THREE.Fog('#d8e4f0', 560, 1050);

    const camera = new THREE.PerspectiveCamera(50, 1, 0.3, 1200);
    camera.position.copy(OVERVIEW_POS);

    const hemi = new THREE.HemisphereLight(0xf6f9ff, 0x7e8894, 1.08);
    scene.add(hemi);
    const dirLight = new THREE.DirectionalLight(0xfff9ee, 1.38);
    dirLight.position.set(95, 138, 72);
    scene.add(dirLight);
    const fillLight = new THREE.DirectionalLight(0xd9e8ff, 0.55);
    fillLight.position.set(-95, 72, -85);
    scene.add(fillLight);

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.rotateSpeed = 0.8;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.minDistance = 10;
    controls.maxDistance = 560;
    controls.target.copy(OVERVIEW_TARGET);
    controls.update();

    const world = buildStadiumWorld(stadiumData, { photoMap, highlightPhotos: false, colorMode: 'realistic' });
    scene.add(world.root);

    const highlightSeatMesh = new THREE.Mesh(
        createSeatGeometry(false),
        new THREE.MeshBasicMaterial({ color: 0xdfc69f })
    );
    highlightSeatMesh.visible = false;
    scene.add(highlightSeatMesh);

    let viewMode = 'zone';
    let orbitMode = 'origin'; // 'origin' | 'zoneFocus'
    let zonePickerActive = false;
    let zonePickerFilterStand = null;
    let zoneSelectOpen = false;
    let zoneSelectJustOpened = false;
    let zoneSelectOpenTimer = null;
    let activePickerEl = null;
    let pushedDetailHistory = false;
    let currentPovFov = 55;
    let hoveredZoneId = null;
    let hoveredSeatId = null;
    let selectedSeat = null;
    let povYaw = 0;
    let povPitch = 0;
    let povDragging = false;
    let povLastX = 0;
    let povLastY = 0;
    let tween = null;

    const bottomLeftEl = document.getElementById('seatBottomLeft');
    const zoneBackOverviewBtn = document.getElementById('zoneBackOverviewBtn');
    const hintPill = document.getElementById('seatHint');
    const tooltip = document.getElementById('seatTooltip');
    const card = document.getElementById('seatCard');
    const cardTitle = document.getElementById('seatCardTitle');
    const cardMeta = document.getElementById('seatCardMeta');
    const cardEnterPov = document.getElementById('enterPovBtn');
    const cardViewPhoto = document.getElementById('viewPhotoBtn');
    const povHud = document.getElementById('seatPovHud');
    const povSeatTitle = document.getElementById('povSeatTitle');
    const povSeatSub = document.getElementById('povSeatSub');
    const povPhotoBtn = document.getElementById('povPhotoBtn');
    const photoOverlay = document.getElementById('seatPhotoPopUpBG');
    const photoTitle = document.getElementById('seatPhotoTitle');
    const photoImg = document.getElementById('seatPhotoImg');
    const standSelect = document.getElementById('standSelect');
    const zoneSelect = document.getElementById('zoneSelect');
    const rowSelect = document.getElementById('rowSelect');
    const seatSelect = document.getElementById('seatSelect');
    const btnOverview = document.getElementById('overviewBtn');
    const zoneInfoPanel = document.getElementById('seatZoneInfoPanel');
    const zoneInfoTitle = document.getElementById('zoneInfoTitle');
    const zoneInfoTag = document.getElementById('zoneInfoTag');
    const zoneInfoMeta = document.getElementById('zoneInfoMeta');
    const zoneInfoPriceBody = document.getElementById('zoneInfoPriceBody');

    if (standSelect) {
        const presentStands = new Set((stadiumData.zones || []).map(z => z.stand).filter(Boolean));
        const orderedStands = [
            ...STAND_ORDER.filter(s => presentStands.has(s)),
            ...[...presentStands].filter(s => !STAND_ORDER.includes(s)),
        ];
        for (const stand of orderedStands) {
            const opt = document.createElement('option');
            opt.value = stand;
            opt.textContent = STAND_LABELS[stand] || stand;
            standSelect.appendChild(opt);
        }
    }

    function setZoneSelectLabels(expanded) {
        if (!zoneSelect) return;
        for (const opt of zoneSelect.options) {
            if (!opt.value) continue;
            if (expanded) {
                opt.textContent = opt.dataset.fullLabel || opt.value;
            } else {
                opt.textContent = opt.selected
                    ? (opt.dataset.shortLabel || opt.value)
                    : (opt.dataset.fullLabel || opt.value);
            }
        }
    }

    function populateZoneDropdown(stand) {
        zoneSelect.innerHTML = '<option value="">세부 구역</option>';
        rowSelect.innerHTML = '<option value="">열 선택</option>';
        seatSelect.innerHTML = '<option value="">좌석</option>';
        if (!stand) return;
        const standZones = (stadiumData.zones || [])
            .filter(z => z.stand === stand)
            .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
        for (const z of standZones) {
            const opt = document.createElement('option');
            opt.value = z.id;
            const subLabel = getZoneSubLabel(z.id);
            const fullLabel = subLabel ? `${z.id}(${subLabel})` : z.id;
            opt.dataset.fullLabel = fullLabel;
            opt.dataset.shortLabel = z.id;
            opt.textContent = fullLabel;
            zoneSelect.appendChild(opt);
        }
        setZoneSelectLabels(false);
    }

    function syncStandAndZoneDropdowns(zoneId) {
        const stand = world.zoneMap.get(zoneId)?.zone?.stand || '';
        if (standSelect && standSelect.value !== stand) {
            standSelect.value = stand;
            populateZoneDropdown(stand);
        }
        zoneSelect.value = zoneId;
        setZoneSelectLabels(false);
    }

    function resetSelectionDropdowns() {
        if (standSelect) standSelect.value = '';
        populateZoneDropdown('');
    }

    function populateRowDropdown(zoneId) {
        rowSelect.innerHTML = '<option value="">열 선택</option>';
        seatSelect.innerHTML = '<option value="">좌석</option>';
        const info = world.zoneMap.get(zoneId);
        if (!info) return;
        info.zone.rows.forEach((r, rIdx) => {
            const opt = document.createElement('option');
            opt.value = String(rIdx);
            opt.textContent = `${r.label}열`;
            rowSelect.appendChild(opt);
        });
    }

    function populateSeatDropdown(zoneId, rowIdx) {
        seatSelect.innerHTML = '<option value="">좌석</option>';
        const info = world.zoneMap.get(zoneId);
        const row = info?.zone?.rows?.[rowIdx];
        if (!row) return;
        row.seats.forEach((sNum, cIdx) => {
            if (sNum === null || sNum === undefined) return;
            const opt = document.createElement('option');
            opt.value = String(cIdx);
            opt.textContent = `${sNum}번`;
            seatSelect.appendChild(opt);
        });
    }

    function setRoofTransparent(targetStand) {
        for (const roof of world.roofGroups || []) {
            const transparent = targetStand === 'ALL' || (Boolean(targetStand) && roof.stand === targetStand);
            const opacity = transparent ? 0.14 : 1;
            for (const mat of roof.fadeMaterials) {
                if (mat.transparent === transparent && mat.opacity === opacity) continue;
                mat.transparent = transparent;
                mat.opacity = opacity;
                mat.depthWrite = !transparent;
                mat.needsUpdate = true;
            }
        }
    }

    function applyZonePickerVisual(active, filterStand = null) {
        const nextFilter = active ? filterStand : null;
        if (zonePickerActive === active && zonePickerFilterStand === nextFilter) return;
        zonePickerActive = active;
        zonePickerFilterStand = nextFilter;

        if (active) {
            setRoofTransparent(nextFilter ? (nextFilter === 'W' ? 'W' : null) : 'ALL');
        } else {
            const currentZoneStand = world.zoneMap.get(zoneSelect.value)?.zone?.stand;
            const facingW = viewMode === 'seat' && (currentZoneStand === 'W' || controls.target.z > 18);
            setRoofTransparent(facingW ? 'W' : null);
        }

        for (const info of world.zoneMap.values()) {
            const highlightZone = active && (!nextFilter || info.zone.stand === nextFilter);
            info.deckMesh.material.color.copy(
                highlightZone ? info.deckMesh.userData.zoneDeckColor : info.deckMesh.userData.realisticDeckColor
            );
            info.sprite.visible = highlightZone && viewMode !== 'pov';
        }

        const tmpColor = new THREE.Color();
        const zoneColorCache = new Map();
        for (let i = 0; i < world.seatRecords.length; i++) {
            const rec = world.seatRecords[i];
            if (!rec) continue;
            if (active && (!nextFilter || rec.zone.stand === nextFilter)) {
                let zc = zoneColorCache.get(rec.zoneId);
                if (!zc) {
                    zc = new THREE.Color(rec.zone.color || '#122b63');
                    if (rec.zone.open === false) zc.lerp(new THREE.Color('#999999'), 0.4);
                    zoneColorCache.set(rec.zoneId, zc);
                }
                tmpColor.copy(zc);
            } else {
                tmpColor.copy(getRealisticSeatColor(rec.zone, rec.rowIdx, rec.colIdx));
            }
            world.seatMesh.setColorAt(i, tmpColor);
        }
        if (world.seatMesh.instanceColor) {
            world.seatMesh.instanceColor.needsUpdate = true;
        }
    }

    function moveToTopDownView() {
        const stageH = stageEl.clientHeight || window.innerHeight || 1;
        const topBarEl = document.getElementById('seatTopBar');
        const topBarBottom = topBarEl ? Math.max(0, topBarEl.getBoundingClientRect().bottom) : 0;
        const topBarFrac = Math.min(0.32, Math.max(0.06, topBarBottom / stageH));
        const usableFrac = 1 - topBarFrac;

        const tanHalfV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        const tanHalfH = tanHalfV * (camera.aspect || 1);

        // With N (-X) at top, S (+X) at bottom, E (-Z) at right, W (+Z) at left:
        // Vertical world span is X (~216m) + margin; horizontal world span is Z (~154m) + margin.
        const needDistV = (238 / usableFrac) / (2 * tanHalfV);
        const needDistH = 178 / (2 * tanHalfH);
        const topDist = Math.min(540, Math.max(220, needDistV, needDistH));

        const visibleV = 2 * topDist * tanHalfV;
        const shiftTowardN = -(topBarFrac * 0.45) * visibleV;

        const topTarget = new THREE.Vector3(shiftTowardN, 4, 0);
        const topPos = new THREE.Vector3(shiftTowardN + 10, 4 + topDist, 0);
        if (controls.maxDistance < topDist + 20) {
            controls.maxDistance = topDist + 20;
        }
        startCameraTween(topPos, topTarget, 650);
    }

    function syncFloatingLayout() {
        if (bottomLeftEl) {
            bottomLeftEl.style.bottom = '';
            bottomLeftEl.style.left = '';
        }
        if (zoneInfoPanel) {
            zoneInfoPanel.style.right = '';
        }
        const stageH = stageEl.clientHeight || window.innerHeight;
        const stageW = stageEl.clientWidth || window.innerWidth;
        const isMobile = window.innerWidth < 768;
        const outerBottom = isMobile ? 12 : 20;
        const outerX = isMobile ? 10 : 24;
        const gap = isMobile ? 8 : 10;

        let activeBar = null;
        if (viewMode === 'pov' && povHud && povHud.style.display === 'flex') {
            activeBar = povHud;
        } else if (viewMode === 'seat' && card && card.style.display === 'flex') {
            activeBar = card;
        }

        const barBottom = activeBar ? (parseFloat(getComputedStyle(activeBar).bottom) || outerBottom) : outerBottom;
        const liftedBottom = activeBar ? barBottom + (activeBar.offsetHeight || 105) + gap : outerBottom;

        const panelVisible = Boolean(zoneInfoPanel && zoneInfoPanel.style.display !== 'none');
        let panelShown = false;
        let panelH = 0;
        let panelW = 0;
        let panelBottom = outerBottom;

        if (panelVisible) {
            zoneInfoPanel.style.visibility = '';
            zoneInfoPanel.style.bottom = `${outerBottom}px`;
            panelH = zoneInfoPanel.offsetHeight || 0;
            panelW = zoneInfoPanel.offsetWidth || 0;
            panelBottom = activeBar ? liftedBottom : outerBottom;
            zoneInfoPanel.style.bottom = `${panelBottom}px`;
            panelShown = true;
        } else if (zoneInfoPanel) {
            zoneInfoPanel.style.bottom = '';
            zoneInfoPanel.style.visibility = '';
        }

        const bottomLeftW = bottomLeftEl ? (bottomLeftEl.offsetWidth || 0) : 0;
        const bottomLeftH = bottomLeftEl ? (bottomLeftEl.offsetHeight || 0) : 0;
        let leftBottom = outerBottom;

        if (bottomLeftEl) {
            if (viewMode === 'pov') {
                const needW = bottomLeftW + (panelShown ? panelW : 0) + (outerX * 2 + gap);
                leftBottom = (panelShown && needW > stageW) ? (panelBottom + panelH + gap) : liftedBottom;
                bottomLeftEl.style.bottom = `${leftBottom}px`;
            } else if (isMobile && viewMode === 'seat' && panelShown && !activeBar) {
                const needW = bottomLeftW + panelW + (outerX * 2 + gap);
                if (needW > stageW) {
                    leftBottom = panelBottom + panelH + gap;
                    bottomLeftEl.style.bottom = `${leftBottom}px`;
                }
            }
        }

        if (isMobile && panelShown) {
            const topBarEl = document.getElementById('seatTopBar');
            const topBarBottom = topBarEl ? topBarEl.getBoundingClientRect().bottom : 0;
            const leftStackedAbovePanel = bottomLeftEl && viewMode === 'pov' && leftBottom > panelBottom;
            const highestTop = leftStackedAbovePanel
                ? stageH - leftBottom - bottomLeftH
                : stageH - panelBottom - panelH;
            if (topBarBottom + gap > highestTop) {
                zoneInfoPanel.style.visibility = 'hidden';
                if (bottomLeftEl && viewMode === 'pov') {
                    bottomLeftEl.style.bottom = `${liftedBottom}px`;
                }
            }
        }
    }

    function updateZoneInfoPanel(zoneId) {
        if (!zoneInfoPanel) return;
        const info = zoneId ? world.zoneMap.get(zoneId) : null;
        if (!info || viewMode === 'zone') {
            zoneInfoPanel.style.display = 'none';
            zoneInfoPanel.classList.remove('povMode', 'cardOpen');
            syncFloatingLayout();
            return;
        }
        const { zone } = info;
        const subLabel = getZoneSubLabel(zone.id);
        const ticket = getZoneTicketInfo(zone);
        zoneInfoTitle.textContent = subLabel ? `${zone.id}구역(${subLabel})` : `${zone.id}구역`;
        zoneInfoTag.textContent = `${zone.tier}층 · ${getZoneRoofText(zone)}`;
        const openTxt = zone.open === false ? ' · 미운영 좌석' : '';
        const warnTxt = CHEERING_ZONES.has(zone.id) ? ` · ${CHEERING_NOTICE}` : '';
        zoneInfoMeta.textContent = `${getZoneStandText(zone)}${openTxt}${warnTxt}`;
        zoneInfoPriceBody.innerHTML = ticket.rows
            .map(r => `<tr><td>${r.type}</td><td>${r.advance}</td><td>${r.onsite}</td></tr>`)
            .join('');
        zoneInfoPanel.classList.toggle('povMode', viewMode === 'pov');
        zoneInfoPanel.classList.toggle('cardOpen', viewMode === 'seat' && card.style.display === 'flex');
        zoneInfoPanel.style.display = 'block';
        syncFloatingLayout();
    }

    function openZonePicker(selectEl = zoneSelect) {
        const alreadyTopDown = viewMode === 'zone' && camera.position.y > 180;
        activePickerEl = selectEl;
        zoneSelectOpen = true;
        zoneSelectJustOpened = true;
        clearTimeout(zoneSelectOpenTimer);
        zoneSelectOpenTimer = setTimeout(() => {
            zoneSelectJustOpened = false;
        }, 180);
        if (selectEl === zoneSelect) {
            setZoneSelectLabels(true);
        }
        viewMode = 'zone';
        orbitMode = 'origin';
        selectedSeat = null;
        setSeatHighlight(null);
        card.style.display = 'none';
        controls.enabled = true;
        camera.fov = 50;
        camera.updateProjectionMatrix();
        const filterStand = selectEl === zoneSelect ? (standSelect?.value || null) : null;
        applyZonePickerVisual(true, filterStand);
        updateModeUI();
        updateZoneInfoPanel(null);
        if (!alreadyTopDown) {
            moveToTopDownView();
        }
    }

    function closeZonePicker(shouldBlur = true) {
        zoneSelectOpen = false;
        zoneSelectJustOpened = false;
        clearTimeout(zoneSelectOpenTimer);
        applyZonePickerVisual(false, null);
        setZoneSelectLabels(false);
        if (shouldBlur && activePickerEl && document.activeElement === activePickerEl) {
            activePickerEl.blur();
        }
        activePickerEl = null;
    }

    function setPovFov(val) {
        currentPovFov = val;
        camera.fov = val;
        camera.updateProjectionMatrix();
        document.querySelectorAll('.fovPreset').forEach(btn => {
            btn.classList.toggle('active', Number(btn.dataset.fov) === val);
        });
    }

    function pushDetailHistory() {
        if (!pushedDetailHistory) {
            history.pushState({ seat3dView: 'detail' }, '');
            pushedDetailHistory = true;
        }
    }

    function updateResize() {
        const w = stageEl.clientWidth || window.innerWidth;
        const h = stageEl.clientHeight || window.innerHeight;
        camera.aspect = w / Math.max(1, h);
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        syncFloatingLayout();
    }
    updateResize();
    new ResizeObserver(updateResize).observe(stageEl);
    const hudRo = new ResizeObserver(syncFloatingLayout);
    if (povHud) hudRo.observe(povHud);
    if (card) hudRo.observe(card);
    if (zoneInfoPanel) hudRo.observe(zoneInfoPanel);

    function setZoneHover(zoneId) {
        if (hoveredZoneId === zoneId) return;
        if (hoveredZoneId && world.zoneMap.has(hoveredZoneId)) {
            const prev = world.zoneMap.get(hoveredZoneId).deckMesh;
            prev.material.emissive.setHex(0x000000);
            prev.material.emissiveIntensity = 0;
        }
        hoveredZoneId = zoneId;
        if (hoveredZoneId && world.zoneMap.has(hoveredZoneId)) {
            const cur = world.zoneMap.get(hoveredZoneId).deckMesh;
            cur.material.emissive.set('#dfc69f');
            cur.material.emissiveIntensity = 0.45;
        }
    }

    function setSeatHighlight(rec) {
        if (!rec) {
            highlightSeatMesh.visible = false;
            return;
        }
        highlightSeatMesh.visible = true;
        highlightSeatMesh.position.set(rec.x, rec.y + 0.02, rec.z);
        highlightSeatMesh.rotation.set(0, rec.yaw, 0);
        highlightSeatMesh.scale.setScalar(rec.zone.isTable ? 1.18 : 1.12);
    }

    function updateModeUI() {
        for (const info of world.zoneMap.values()) {
            info.sprite.visible =
                zonePickerActive &&
                viewMode !== 'pov' &&
                (!zonePickerFilterStand || info.zone.stand === zonePickerFilterStand);
        }
        if (viewMode === 'zone') {
            if (zoneBackOverviewBtn) zoneBackOverviewBtn.style.display = 'none';
            hintPill.style.display = '';
            hintPill.textContent = '휠로 확대·축소, 구역 클릭하여 세부 정보 확인';
            povHud.style.display = 'none';
        } else if (viewMode === 'seat') {
            const showBottomLeft = orbitMode === 'zoneFocus' && card.style.display !== 'flex';
            if (zoneBackOverviewBtn) zoneBackOverviewBtn.style.display = showBottomLeft ? 'inline-flex' : 'none';
            hintPill.style.display = card.style.display === 'flex' ? 'none' : '';
            hintPill.textContent = '좌석 클릭하여 시야 확인';
            povHud.style.display = 'none';
        } else {
            if (zoneBackOverviewBtn) zoneBackOverviewBtn.style.display = 'inline-flex';
            hintPill.style.display = 'none';
            card.style.display = 'none';
            povHud.style.display = 'flex';
        }
        syncFloatingLayout();
    }

    function startCameraTween(toPos, toTarget, duration = 650, onDone = null) {
        tween = {
            start: performance.now(),
            duration,
            fromPos: camera.position.clone(),
            toPos: toPos.clone(),
            fromTarget: controls.target.clone(),
            toTarget: toTarget.clone(),
            onDone,
        };
    }

    function focusOnZone(zoneId) {
        const info = world.zoneMap.get(zoneId);
        if (!info) return;
        const { centerPos, zone, topY } = info;
        const len = Math.hypot(centerPos.x, centerPos.z) || 1;
        const camPos = new THREE.Vector3(
            centerPos.x - (centerPos.x / len) * 22,
            Math.max(10, topY + 9),
            centerPos.z - (centerPos.z / len) * 22
        );
        const camTarget = new THREE.Vector3(centerPos.x, (zone.elevation + topY) / 2, centerPos.z);

        orbitMode = 'zoneFocus';
        viewMode = 'seat';
        selectedSeat = null;
        setSeatHighlight(null);
        card.style.display = 'none';
        controls.enabled = true;
        camera.fov = 50;
        camera.updateProjectionMatrix();
        if (!zonePickerActive) {
            setRoofTransparent(zone.stand || null);
        }
        updateModeUI();
        pushDetailHistory();
        startCameraTween(camPos, camTarget, 650);

        syncStandAndZoneDropdowns(zoneId);
        populateRowDropdown(zoneId);
        updateZoneInfoPanel(zoneId);
    }

    function openSeatCard(rec) {
        selectedSeat = rec;
        setSeatHighlight(rec);
        card.style.display = 'flex';
        cardTitle.textContent = `${rec.zoneId}구역 ${rec.rowLabel}열 ${rec.seatNum}번`;
        const openTxt = rec.zone.open === false ? ' · 미운영 좌석' : '';
        const photoTxt = rec.photoFile ? ' · 사진 등록됨' : '';
        const warnTxt = CHEERING_ZONES.has(rec.zoneId) ? ` · ${CHEERING_NOTICE}` : '';
        cardMeta.textContent = `${rec.zone.tier}층 · ${getZoneStandText(rec.zone)}${openTxt}${photoTxt}${warnTxt}`;
        cardViewPhoto.style.display = rec.photoFile ? 'inline-flex' : 'none';
        if (zoneBackOverviewBtn) zoneBackOverviewBtn.style.display = 'none';
        hintPill.style.display = 'none';
        pushDetailHistory();

        syncStandAndZoneDropdowns(rec.zoneId);
        populateRowDropdown(rec.zoneId);
        rowSelect.value = String(rec.rowIdx);
        populateSeatDropdown(rec.zoneId, rec.rowIdx);
        seatSelect.value = String(rec.colIdx);
        updateZoneInfoPanel(rec.zoneId);
    }

    function applyPovCamera() {
        const euler = new THREE.Euler(povPitch, povYaw, 0, 'YXZ');
        camera.quaternion.setFromEuler(euler);
    }

    function enterPov(rec) {
        if (!rec) return;
        selectedSeat = rec;
        closeZonePicker(false);
        setZoneHover(null);
        setSeatHighlight(null);
        tooltip.style.display = 'none';
        card.style.display = 'none';

        const eyePos = new THREE.Vector3(rec.x, rec.y + 1.15, rec.z);
        const pitchCenter = new THREE.Vector3(0, 1.2, 0);

        const dir = pitchCenter.clone().sub(eyePos).normalize();
        povYaw = Math.atan2(-dir.x, -dir.z);
        povPitch = Math.asin(Math.max(-0.85, Math.min(0.85, dir.y)));

        viewMode = 'pov';
        controls.enabled = false;
        setRoofTransparent(null);
        updateModeUI();
        pushDetailHistory();

        povSeatTitle.textContent = `${rec.zoneId}구역 ${rec.rowLabel}열 ${rec.seatNum}번`;
        const povWarn = CHEERING_ZONES.has(rec.zoneId) ? ` · ${CHEERING_NOTICE}` : '';
        povSeatSub.textContent = `${rec.zone.tier}층 · ${getZoneStandText(rec.zone)}${povWarn}`;
        povPhotoBtn.style.display = rec.photoFile ? 'inline-flex' : 'none';
        povPhotoBtn.disabled = !rec.photoFile;
        povPhotoBtn.textContent = '사진 보기';

        syncStandAndZoneDropdowns(rec.zoneId);
        populateRowDropdown(rec.zoneId);
        rowSelect.value = String(rec.rowIdx);
        populateSeatDropdown(rec.zoneId, rec.rowIdx);
        seatSelect.value = String(rec.colIdx);

        setPovFov(currentPovFov);
        updateZoneInfoPanel(rec.zoneId);

        startCameraTween(eyePos, pitchCenter, 550, () => {
            camera.position.copy(eyePos);
            applyPovCamera();
        });
    }

    function returnToOverview() {
        closeZonePicker(false);
        setRoofTransparent(null);
        orbitMode = 'origin';
        viewMode = 'zone';
        selectedSeat = null;
        setSeatHighlight(null);
        card.style.display = 'none';
        resetSelectionDropdowns();
        controls.enabled = true;
        camera.fov = 50;
        camera.updateProjectionMatrix();
        updateModeUI();
        updateZoneInfoPanel(null);
        startCameraTween(OVERVIEW_POS, OVERVIEW_TARGET, 700);
    }

    function findAdjacentSeat(dRow, dCol) {
        if (!selectedSeat) return null;
        const rMap = world.seatGridMap.get(selectedSeat.zoneId);
        if (!rMap) return null;

        const nextRow = selectedSeat.rowIdx + dRow;
        const maxRow = selectedSeat.zone.rows.length - 1;
        if (nextRow < 0 || nextRow > maxRow) return null;

        const cMap = rMap.get(nextRow);
        if (!cMap) return null;

        if (dCol === 0) {
            if (cMap.has(selectedSeat.colIdx)) return world.seatRecords[cMap.get(selectedSeat.colIdx)];
            for (let offset = 1; offset <= 10; offset++) {
                if (cMap.has(selectedSeat.colIdx + offset)) return world.seatRecords[cMap.get(selectedSeat.colIdx + offset)];
                if (cMap.has(selectedSeat.colIdx - offset)) return world.seatRecords[cMap.get(selectedSeat.colIdx - offset)];
            }
            return null;
        }

        let c = selectedSeat.colIdx + dCol;
        const maxCol = selectedSeat.zone.rows[nextRow].seats.length - 1;
        while (c >= 0 && c <= maxCol) {
            if (cMap.has(c)) return world.seatRecords[cMap.get(c)];
            c += dCol;
        }
        return null;
    }

    function openPhotoModal() {
        if (!selectedSeat || !selectedSeat.photoFile) return;
        photoTitle.textContent = `${selectedSeat.zoneId}구역 ${selectedSeat.rowLabel}열 ${selectedSeat.seatNum}번 실제 시야`;
        photoImg.src = `../files/stadium/${selectedSeat.photoFile}`;
        photoOverlay.style.display = 'flex';
    }

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let pointerDownPos = null;
    let lastRaycastTime = 0;

    function updatePointerNdc(clientX, clientY) {
        const rect = canvas.getBoundingClientRect();
        pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    }

    function findPovTargetSeat(clientX, clientY) {
        updatePointerNdc(clientX, clientY);
        raycaster.setFromCamera(pointerNdc, camera);
        const allowed = selectedSeat ? world.zoneNeighbors?.get(selectedSeat.zoneId) : null;
        const seatHits = raycaster.intersectObject(world.seatMesh, false);
        for (const h of seatHits) {
            if (h.instanceId === undefined) continue;
            const rec = world.seatRecords[h.instanceId];
            if (!rec || rec.instanceId === selectedSeat?.instanceId) continue;
            if (allowed && !allowed.has(rec.zoneId)) continue;
            return rec;
        }
        return null;
    }

    function renderSeatTooltip(rec, clientX, clientY) {
        tooltip.style.display = 'block';
        tooltip.style.left = `${Math.min(window.innerWidth - 220, clientX + 14)}px`;
        tooltip.style.top = `${Math.max(12, clientY - 14)}px`;
        tooltip.innerHTML = `
            <div class="tooltipTitle">${rec.zoneId}구역 ${rec.rowLabel}열 ${rec.seatNum}번</div>
            <div class="tooltipSub">${rec.zone.tier}층 · ${getZoneStandText(rec.zone)}</div>
            ${CHEERING_ZONES.has(rec.zoneId) ? `<div class="tooltipWarn">${CHEERING_NOTICE}</div>` : ''}
            ${rec.photoFile ? `<span class="tooltipPhoto">실사 사진 있음</span>` : ''}
        `;
    }

    canvas.addEventListener('pointerdown', e => {
        pointerDownPos = { x: e.clientX, y: e.clientY };
        if (viewMode === 'pov') {
            tooltip.style.display = 'none';
            povDragging = true;
            povLastX = e.clientX;
            povLastY = e.clientY;
        }
    });

    canvas.addEventListener('pointermove', e => {
        if (viewMode === 'pov') {
            if (povDragging) {
                const dx = e.clientX - povLastX;
                const dy = e.clientY - povLastY;
                povLastX = e.clientX;
                povLastY = e.clientY;

                const sens = (camera.fov / 60) * 0.0032;
                povYaw += dx * sens;
                povPitch = Math.max(-1.25, Math.min(1.15, povPitch + dy * sens));
                applyPovCamera();
                return;
            }
            if (e.pointerType === 'touch') return;
            const now = performance.now();
            if (now - lastRaycastTime < 36) return;
            lastRaycastTime = now;
            const targetRec = findPovTargetSeat(e.clientX, e.clientY);
            if (targetRec) {
                canvas.style.cursor = 'pointer';
                renderSeatTooltip(targetRec, e.clientX, e.clientY);
            } else {
                tooltip.style.display = 'none';
                canvas.style.cursor = 'grab';
            }
            return;
        }

        if (e.pointerType === 'touch') return;

        const now = performance.now();
        if (now - lastRaycastTime < 28) return;
        lastRaycastTime = now;

        updatePointerNdc(e.clientX, e.clientY);
        raycaster.setFromCamera(pointerNdc, camera);

        if (viewMode === 'zone') {
            setSeatHighlight(null);
            hoveredSeatId = null;
            const hits = raycaster.intersectObjects(world.zoneMeshes, false);
            if (hits.length > 0) {
                const zId = hits[0].object.userData.zoneId;
                const info = world.zoneMap.get(zId);
                setZoneHover(zId);
                canvas.style.cursor = 'pointer';
                if (info) {
                    const subLabel = getZoneSubLabel(zId);
                    const ticket = getZoneTicketInfo(info.zone);
                    tooltip.style.display = 'block';
                    tooltip.style.left = `${Math.min(window.innerWidth - 220, e.clientX + 14)}px`;
                    tooltip.style.top = `${Math.max(12, e.clientY - 14)}px`;
                    tooltip.innerHTML = `
                        <div class="tooltipTitle">${zId}구역(${subLabel ? `${subLabel} · ` : ''}${info.zone.tier}층)</div>
                        <div class="tooltipSub">${getZoneStandText(info.zone)}${info.zone.open === false ? ' · 미운영 좌석' : ''}</div>
                        <div class="tooltipPrice">${ticket.hoverPrice}</div>
                        ${CHEERING_ZONES.has(zId) ? `<div class="tooltipWarn">${CHEERING_NOTICE}</div>` : ''}
                    `;
                }
            } else {
                setZoneHover(null);
                tooltip.style.display = 'none';
                canvas.style.cursor = 'grab';
            }
        } else if (viewMode === 'seat') {
            setZoneHover(null);
            const seatHits = raycaster.intersectObject(world.seatMesh, false);
            if (seatHits.length > 0 && seatHits[0].instanceId !== undefined) {
                const rec = world.seatRecords[seatHits[0].instanceId];
                if (rec) {
                    hoveredSeatId = rec.instanceId;
                    setSeatHighlight(rec);
                    canvas.style.cursor = 'pointer';
                    renderSeatTooltip(rec, e.clientX, e.clientY);
                    return;
                }
            }
            hoveredSeatId = null;
            setSeatHighlight(selectedSeat);
            tooltip.style.display = 'none';
            canvas.style.cursor = 'grab';
        }
    });

    canvas.addEventListener('pointerup', e => {
        if (viewMode === 'pov') {
            povDragging = false;
            const moved = pointerDownPos ? Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) : 99;
            pointerDownPos = null;
            if (moved <= 7) {
                const targetRec = findPovTargetSeat(e.clientX, e.clientY);
                if (targetRec) enterPov(targetRec);
            }
            return;
        }
        if (!pointerDownPos) return;
        const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
        pointerDownPos = null;
        if (moved > 7) return;

        updatePointerNdc(e.clientX, e.clientY);
        raycaster.setFromCamera(pointerNdc, camera);

        if (viewMode === 'zone') {
            const hits = raycaster.intersectObjects(world.zoneMeshes, false);
            if (hits.length > 0) {
                tooltip.style.display = 'none';
                focusOnZone(hits[0].object.userData.zoneId);
            }
        } else if (viewMode === 'seat') {
            const seatHits = raycaster.intersectObject(world.seatMesh, false);
            if (seatHits.length > 0 && seatHits[0].instanceId !== undefined) {
                const rec = world.seatRecords[seatHits[0].instanceId];
                if (rec) {
                    if (e.pointerType === 'touch') {
                        openSeatCard(rec);
                    } else {
                        enterPov(rec);
                    }
                    return;
                }
            }
            const zHits = raycaster.intersectObjects(world.zoneMeshes, false);
            if (zHits.length > 0) {
                focusOnZone(zHits[0].object.userData.zoneId);
            }
        }
    });

    canvas.addEventListener('pointerleave', () => {
        povDragging = false;
        tooltip.style.display = 'none';
        setZoneHover(null);
    });

    canvas.addEventListener('wheel', e => {
        if (viewMode !== 'pov') return;
        e.preventDefault();
        const curIdx = FOV_PRESETS.indexOf(currentPovFov);
        const baseIdx = curIdx === -1 ? 1 : curIdx;
        const nextIdx = Math.max(0, Math.min(FOV_PRESETS.length - 1, baseIdx + (e.deltaY > 0 ? 1 : -1)));
        setPovFov(FOV_PRESETS[nextIdx]);
    }, { passive: false });

    controls.addEventListener('change', () => {
        if (viewMode === 'pov' || tween) return;
        const dist = camera.position.distanceTo(controls.target);
        const exitThreshold = orbitMode === 'zoneFocus' ? ZONE_FOCUS_EXIT_DIST : STAGE_DIST_THRESHOLD;
        const nextMode = dist > exitThreshold ? 'zone' : 'seat';
        if (nextMode !== viewMode) {
            viewMode = nextMode;
            if (viewMode === 'zone') {
                if (orbitMode === 'zoneFocus') {
                    resetSelectionDropdowns();
                }
                orbitMode = 'origin';
                setSeatHighlight(null);
                card.style.display = 'none';
                updateZoneInfoPanel(null);
            } else if (viewMode === 'seat') {
                const activeZoneId = (orbitMode === 'zoneFocus' && zoneSelect.value) ? zoneSelect.value : null;
                updateZoneInfoPanel(activeZoneId);
            }
            updateModeUI();
        }
        if (!zonePickerActive) {
            const currentZoneStand = world.zoneMap.get(zoneSelect.value)?.zone?.stand;
            const facingW = viewMode === 'seat' && (controls.target.z > 18 || (orbitMode === 'zoneFocus' && currentZoneStand === 'W'));
            setRoofTransparent(facingW ? 'W' : null);
        }
    });

    function attachZonePickerEvents(selectEl) {
        if (!selectEl) return;
        selectEl.addEventListener('mousedown', () => {
            if (zoneSelectOpen && activePickerEl === selectEl && !zoneSelectJustOpened) {
                closeZonePicker(true);
            } else if (!zoneSelectOpen || activePickerEl !== selectEl) {
                openZonePicker(selectEl);
            }
        });
        selectEl.addEventListener('mouseup', () => {
            if (zoneSelectOpen && activePickerEl === selectEl && !zoneSelectJustOpened) {
                closeZonePicker(true);
            }
        });
        selectEl.addEventListener('click', () => {
            if (zoneSelectOpen && activePickerEl === selectEl && !zoneSelectJustOpened) {
                closeZonePicker(true);
            }
        });
        selectEl.addEventListener('keydown', e => {
            if (e.key === 'Escape' || e.key === 'Tab') {
                closeZonePicker(true);
            } else if (e.key === 'Enter') {
                if (zoneSelectOpen && activePickerEl === selectEl) closeZonePicker(true);
                else openZonePicker(selectEl);
            } else if (e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                if (!zoneSelectOpen || activePickerEl !== selectEl) openZonePicker(selectEl);
            }
        });
        selectEl.addEventListener('focus', () => {
            if (selectEl === zoneSelect) setZoneSelectLabels(true);
        });
        selectEl.addEventListener('blur', () => {
            if (activePickerEl === selectEl) closeZonePicker(false);
            else if (selectEl === zoneSelect) setZoneSelectLabels(false);
        });
    }

    attachZonePickerEvents(standSelect);
    attachZonePickerEvents(zoneSelect);

    standSelect?.addEventListener('change', () => {
        const stand = standSelect.value;
        populateZoneDropdown(stand);
        closeZonePicker(true);
    });

    zoneSelect.addEventListener('change', () => {
        const zId = zoneSelect.value;
        closeZonePicker(true);
        if (zId) focusOnZone(zId);
    });

    window.addEventListener('pointerdown', e => {
        if (zoneSelectOpen && e.target !== zoneSelect && e.target !== standSelect) {
            closeZonePicker(true);
        }
    }, true);

    rowSelect.addEventListener('change', () => {
        const zId = zoneSelect.value;
        const rIdx = parseInt(rowSelect.value, 10);
        if (!zId || Number.isNaN(rIdx)) return;
        populateSeatDropdown(zId, rIdx);
    });

    seatSelect.addEventListener('change', () => {
        const zId = zoneSelect.value;
        const rIdx = parseInt(rowSelect.value, 10);
        const cIdx = parseInt(seatSelect.value, 10);
        const instId = world.seatGridMap.get(zId)?.get(rIdx)?.get(cIdx);
        if (instId !== undefined) {
            enterPov(world.seatRecords[instId]);
        }
    });

    const handleGoOverview = () => {
        if (photoOverlay && photoOverlay.style.display === 'flex') {
            photoOverlay.style.display = 'none';
            photoImg.removeAttribute('src');
        }
        if (pushedDetailHistory) {
            history.back();
        } else {
            returnToOverview();
        }
    };

    window.addEventListener('popstate', () => {
        if (photoOverlay && photoOverlay.style.display === 'flex') {
            photoOverlay.style.display = 'none';
            photoImg.removeAttribute('src');
        }
        if (viewMode !== 'zone') {
            pushedDetailHistory = false;
            returnToOverview();
        } else {
            pushedDetailHistory = false;
        }
    });

    btnOverview?.addEventListener('click', handleGoOverview);
    zoneBackOverviewBtn?.addEventListener('click', () => {
        if (viewMode === 'pov') {
            if (selectedSeat) focusOnZone(selectedSeat.zoneId);
            else handleGoOverview();
        } else {
            handleGoOverview();
        }
    });

    document.getElementById('seatCardClose')?.addEventListener('click', () => {
        card.style.display = 'none';
        selectedSeat = null;
        setSeatHighlight(null);
        if (orbitMode !== 'zoneFocus') {
            resetSelectionDropdowns();
        }
        updateModeUI();
        updateZoneInfoPanel(orbitMode === 'zoneFocus' ? (zoneSelect.value || null) : null);
    });

    cardEnterPov?.addEventListener('click', () => enterPov(selectedSeat));
    cardViewPhoto?.addEventListener('click', openPhotoModal);
    povPhotoBtn?.addEventListener('click', openPhotoModal);

    document.getElementById('povZoneBtn')?.addEventListener('click', () => {
        if (selectedSeat) focusOnZone(selectedSeat.zoneId);
        else handleGoOverview();
    });

    document.getElementById('povOverviewBtn')?.addEventListener('click', handleGoOverview);

    document.querySelectorAll('.fovPreset').forEach(btn => {
        btn.addEventListener('click', () => {
            setPovFov(Number(btn.dataset.fov || 55));
        });
    });

    document.getElementById('navLeftBtn')?.addEventListener('click', () => {
        const next = findAdjacentSeat(0, -1);
        if (next) enterPov(next);
    });
    document.getElementById('navRightBtn')?.addEventListener('click', () => {
        const next = findAdjacentSeat(0, 1);
        if (next) enterPov(next);
    });
    document.getElementById('navUpBtn')?.addEventListener('click', () => {
        const next = findAdjacentSeat(1, 0);
        if (next) enterPov(next);
    });
    document.getElementById('navDownBtn')?.addEventListener('click', () => {
        const next = findAdjacentSeat(-1, 0);
        if (next) enterPov(next);
    });

    document.getElementById('seatPhotoClose')?.addEventListener('click', () => {
        photoOverlay.style.display = 'none';
        photoImg.removeAttribute('src');
    });
    photoOverlay?.addEventListener('click', e => {
        if (e.target === photoOverlay) {
            photoOverlay.style.display = 'none';
            photoImg.removeAttribute('src');
        }
    });

    function animate(now) {
        requestAnimationFrame(animate);
        if (tween) {
            const t = Math.min(1, (now - tween.start) / tween.duration);
            const ease = 1 - Math.pow(1 - t, 3);
            camera.position.lerpVectors(tween.fromPos, tween.toPos, ease);
            controls.target.lerpVectors(tween.fromTarget, tween.toTarget, ease);
            if (viewMode === 'pov') {
                camera.lookAt(controls.target);
            }
            if (t >= 1) {
                const done = tween.onDone;
                tween = null;
                if (done) done();
            }
        }
        if (controls.enabled) {
            controls.update();
        }
        renderer.render(scene, camera);
    }
    requestAnimationFrame(animate);

    const loadingEl = document.getElementById('seat3dLoading');
    if (loadingEl) loadingEl.style.display = 'none';
    updateModeUI();

    if (typeof window.afterLoading === 'function') {
        window.afterLoading();
    }
}

if (document.getElementById('stadium3d')) {
    initViewer();
}
