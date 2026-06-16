const canvas = document.getElementById('simCanvas');
const ctx = canvas.getContext('2d');
const graphCanvas = document.getElementById('graphCanvas');
const gCtx = graphCanvas.getContext('2d');

let projectiles = [];
let activeProjectile = null;
let graphData = [];
let shotCount = 0;

const GROUND_Y = canvas.height - 40; 
const OFFSET_X = 60; 
let currentScale = 1.0; 

// ==========================================
// LOGIKA KAMERA (AUTO ZOOM)
// ==========================================
function resetCamera() {
    let h = parseFloat(document.getElementById('inputH').value);
    if (h > 0) currentScale = (canvas.height / 2) / h;
    else currentScale = 5; 
    if (currentScale > 10) currentScale = 10;
}

function autoZoomCamera() {
    let max_x_m = 0;
    let max_y_m = parseFloat(document.getElementById('inputH').value);

    projectiles.forEach(p => {
        if (p.x_m > max_x_m) max_x_m = p.x_m;
        if (p.y_m > max_y_m) max_y_m = p.y_m;
    });

    let maxPixelX = OFFSET_X + (max_x_m * currentScale);
    let maxPixelY = GROUND_Y - (max_y_m * currentScale);

    if (maxPixelX > canvas.width - 50 || maxPixelY < 50) {
        let requiredScaleX = (canvas.width - 100) / (max_x_m || 1);
        let requiredScaleY = (canvas.height - 100) / (max_y_m || 1);
        let targetScale = Math.min(requiredScaleX, requiredScaleY);
        
        if (targetScale < currentScale) {
            currentScale += (targetScale - currentScale) * 0.05; 
        }
    } 
}

// ==========================================
// KELAS PROYEKTIL (DENGAN GESEKAN UDARA)
// ==========================================
class Projectile {
    constructor(v0, angle, mass, g, surface, dragFactor, h) {
        this.x_m = 0; 
        this.y_m = h;
        this.startX = 0;
        this.mass = mass;
        
        let ukuranCm = 3.0 + (mass * 0.001);
        this.drawRadius = ukuranCm * 4; 
        
        let rad = angle * (Math.PI / 180);
        this.vx_m = v0 * Math.cos(rad);
        this.vy_m = v0 * Math.sin(rad); 
        this.g = g;
        
        // Setup Permukaan & Gesekan Udara
        this.drag = dragFactor; 
        
        if (surface === 'licin') {
            this.restitution = 0.8;    // Pantulan tinggi
            this.rollingFriction = 0.98; // Menggelinding sangat jauh
        } else if (surface === 'rumput') {
            this.restitution = 0.4;    // Pantulan teredam
            this.rollingFriction = 0.85; // Cepat berhenti menggelinding
        } else if (surface === 'kasar') {
            this.restitution = 0.1;    // Hampir tidak memantul (seperti jatuh di pasir)
            this.rollingFriction = 0.60; // Langsung macet
        }
        
        this.trail = [];
        this.bounces = 0;
        this.maxForce = 0;
        this.isStopped = false;
        
        this.color = `hsl(${Math.random() * 360}, 80%, 50%)`;
    }

    update(dt) {
        if (this.isStopped) return;

        if (this.trail.length === 0 || Math.abs(this.x_m - this.trail[this.trail.length-1].x_m) > 0.5) {
            this.trail.push({ x_m: this.x_m, y_m: this.y_m });
        }

        // Kalkulasi Gaya Gesek Udara (Drag: F = -k * v^2)
        let v_total = Math.sqrt(this.vx_m**2 + this.vy_m**2);
        
        let Fd_x = -this.drag * v_total * this.vx_m;
        let Fd_y = -this.drag * v_total * this.vy_m;

        let a_x = Fd_x / this.mass;
        let a_y = -this.g + (Fd_y / this.mass);

        // Kinematika Terintegrasi
        this.vx_m += a_x * dt;
        this.vy_m += a_y * dt;
        this.x_m += this.vx_m * dt;
        this.y_m += this.vy_m * dt;

        // Tumbukan Dengan Tanah
        if (this.y_m <= 0) {
            this.y_m = 0;
            
            let deltaV = Math.abs(this.vy_m); 
            let impactForce = (this.mass * deltaV) / 0.1; // Delta T asumsi 0.1s
            if (impactForce > this.maxForce) this.maxForce = impactForce;

            this.bounces++;
            
            // Terapkan Restitusi & Reduksi Horizontal akibat menabrak
            this.vy_m = deltaV * this.restitution; 
            this.vx_m *= this.rollingFriction; 

            if (Math.abs(this.vy_m) < 0.5) {
                this.vy_m = 0;
                // Perlambatan gesekan tanah kontinu saat menggelinding
                this.vx_m *= this.rollingFriction; 
                
                if (Math.abs(this.vx_m) < 0.1) {
                    this.vx_m = 0;
                    this.isStopped = true;
                    updateTable(); 
                }
            }
        }
    }

    draw() {
        if (document.getElementById('showTrail').checked && this.trail.length > 1) {
            ctx.beginPath();
            ctx.strokeStyle = this.color;
            ctx.lineWidth = 2;
            ctx.setLineDash([5, 5]);
            for (let i=0; i<this.trail.length; i++) {
                let px = OFFSET_X + (this.trail[i].x_m * currentScale);
                let py = GROUND_Y - (this.trail[i].y_m * currentScale);
                if (i===0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            }
            ctx.stroke();
            ctx.setLineDash([]);
        }

        let renderX = OFFSET_X + (this.x_m * currentScale);
        let renderY = GROUND_Y - (this.y_m * currentScale);

        ctx.beginPath();
        ctx.arc(renderX, renderY, this.drawRadius, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        ctx.fill();
        ctx.strokeStyle = "#2c3e50";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.closePath();
    }
}

// ==========================================
// RENDER LINGKUNGAN & MERIAM
// ==========================================
function drawEstheticCannon() {
    let h = parseFloat(document.getElementById('inputH').value);
    let angle = parseFloat(document.getElementById('inputAngle').value);
    
    let cX = OFFSET_X;
    let cY = GROUND_Y - (h * currentScale);

    // Tiang Menara Kayu
    ctx.fillStyle = "#7f8c8d";
    ctx.beginPath();
    ctx.moveTo(cX - 15, GROUND_Y);
    ctx.lineTo(cX + 15, GROUND_Y);
    ctx.lineTo(cX + 8, cY);
    ctx.lineTo(cX - 8, cY);
    ctx.fill();

    let rad = -angle * (Math.PI / 180);
    ctx.save();
    ctx.translate(cX, cY);
    ctx.rotate(rad);

    let bLen = 50;
    let bThickBack = 12;
    let bThickFront = 8;
    
    let grad = ctx.createLinearGradient(0, -bThickBack, 0, bThickBack);
    grad.addColorStop(0, "#95a5a6");
    grad.addColorStop(0.5, "#2c3e50");
    grad.addColorStop(1, "#1a252f");

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-10, bThickBack);
    ctx.lineTo(bLen, bThickFront);
    ctx.lineTo(bLen, -bThickFront);
    ctx.lineTo(-10, -bThickBack);
    ctx.closePath();
    ctx.fill();

    // Roda
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fillStyle = "#d35400";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#2c3e50";
    ctx.stroke();
    
    ctx.beginPath();
    ctx.arc(0, 0, 3, 0, Math.PI * 2);
    ctx.fillStyle = "#ecf0f1";
    ctx.fill();
    
    ctx.restore();
}

function drawEnvironment() {
    let surface = document.getElementById('inputSurface').value;
    
    // Warna tanah berdasarkan jenis
    if(surface === 'licin') ctx.fillStyle = "#bdc3c7"; // Beton abu-abu
    else if(surface === 'rumput') ctx.fillStyle = "#27ae60"; // Rumput hijau
    else ctx.fillStyle = "#d35400"; // Pasir cokelat/oranye

    ctx.fillRect(0, GROUND_Y, canvas.width, canvas.height - GROUND_Y);
    
    ctx.strokeStyle = "#2c3e50";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y);
    ctx.lineTo(canvas.width, GROUND_Y);
    ctx.stroke();
}

// ==========================================
// KONTROL SISTEM
// ==========================================
function fireCannon() {
    let h = parseFloat(document.getElementById('inputH').value);
    let g = parseFloat(document.getElementById('inputG').value);
    let m = parseFloat(document.getElementById('inputM').value);
    let v0 = parseFloat(document.getElementById('inputV').value);
    let angle = parseFloat(document.getElementById('inputAngle').value);
    let drag = parseFloat(document.getElementById('inputDrag').value);
    let surface = document.getElementById('inputSurface').value;

    let p = new Projectile(v0, angle, m, g, surface, drag, h);
    projectiles.push(p);
    activeProjectile = p;
    graphData = []; 

    shotCount++;
    addTableRow(shotCount, p.color);
}

function addTableRow(id, colorCode) {
    const tbody = document.getElementById('obsTableBody');
    const tr = document.createElement('tr');
    tr.id = `row-${id}`;
    tr.innerHTML = `
        <td style="font-weight:bold; color:${colorCode};">Shot ${id}</td>
        <td id="dist-${id}">Terbang...</td>
        <td id="bounce-${id}">-</td>
        <td id="force-${id}">-</td>
    `;
    tbody.appendChild(tr);
}

function updateTable() {
    if(!activeProjectile) return;
    document.getElementById(`dist-${shotCount}`).innerText = activeProjectile.x_m.toFixed(2);
    document.getElementById(`bounce-${shotCount}`).innerText = activeProjectile.bounces;
    document.getElementById(`force-${shotCount}`).innerText = activeProjectile.maxForce.toFixed(0);
}

function clearAll() {
    projectiles = [];
    activeProjectile = null;
    graphData = [];
    shotCount = 0;
    document.getElementById('obsTableBody').innerHTML = '';
    resetCamera();
}

// ==========================================
// GRAFIK & LOOP
// ==========================================
function drawGraph() {
    gCtx.clearRect(0, 0, graphCanvas.width, graphCanvas.height);
    
    gCtx.strokeStyle = "#f1f5f9"; gCtx.lineWidth = 1;
    for(let i=0; i<graphCanvas.height; i+=20) { 
        gCtx.beginPath(); gCtx.moveTo(0, i); gCtx.lineTo(graphCanvas.width, i); gCtx.stroke(); 
    }

    if (activeProjectile && !activeProjectile.isStopped) {
        graphData.push(activeProjectile.y_m);
        if (graphData.length > graphCanvas.width) graphData.shift();
    }
    
    if (graphData.length > 0) {
        gCtx.beginPath();
        gCtx.strokeStyle = activeProjectile.color;
        gCtx.lineWidth = 2.5;
        
        let maxH = Math.max(...graphData, 10); 
        
        for(let i = 0; i < graphData.length; i++) {
            let x = i;
            let y = graphCanvas.height - ((graphData[i] / maxH) * graphCanvas.height * 0.9);
            if (i === 0) gCtx.moveTo(x, y); else gCtx.lineTo(x, y);
        }
        gCtx.stroke();
    }
}

let lastTime = performance.now();

function draw() {
    let now = performance.now();
    let dt = (now - lastTime) / 1000;
    if (dt > 0.05) dt = 0.05; 
    lastTime = now;

    ctx.fillStyle = "#e0f7fa";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    autoZoomCamera(); 
    drawEnvironment();
    drawEstheticCannon();

    projectiles.forEach(p => {
        p.update(dt * 2); 
        p.draw();
    });

    drawGraph();

    requestAnimationFrame(draw);
}

resetCamera();
draw();