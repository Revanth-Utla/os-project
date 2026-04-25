// js/visualizer.js

class Visualizer {
    constructor(canvasId, simulation, analyzer) {
        this.canvas = document.getElementById(canvasId);
        this.ctx = this.canvas.getContext('2d');
        this.sim = simulation;
        this.analyzer = analyzer;
        this.nodes = new Map(); // id -> { x, y, vx, vy, ...nodeData }
        this.particles = []; // data flow animations
        
        // Resize canvas to fit container
        this.resize();
        window.addEventListener('resize', () => this.resize());
    }

    resize() {
        const rect = this.canvas.parentElement.getBoundingClientRect();
        this.canvas.width = rect.width;
        this.canvas.height = rect.height;
    }

    updateNodes() {
        // Add new processes
        this.sim.processes.forEach(p => {
            if (!this.nodes.has(p.id)) {
                this.nodes.set(p.id, {
                    id: p.id,
                    type: 'Process',
                    ref: p,
                    x: Math.random() * this.canvas.width,
                    y: Math.random() * this.canvas.height,
                    vx: 0, vy: 0
                });
            }
        });

        // Add new resources
        this.sim.resources.forEach(r => {
            if (!this.nodes.has(r.id)) {
                this.nodes.set(r.id, {
                    id: r.id,
                    type: r.type,
                    ref: r,
                    x: Math.random() * this.canvas.width,
                    y: Math.random() * this.canvas.height,
                    vx: 0, vy: 0
                });
            }
        });
    }

    applyForces() {
        const nodes = Array.from(this.nodes.values());
        const center = { x: this.canvas.width / 2, y: this.canvas.height / 2 };

        // Simple spring embedder
        const k = 0.05; // spring constant
        const rep = 5000; // repulsion constant
        const damping = 0.8;

        for (let i = 0; i < nodes.length; i++) {
            let fx = (center.x - nodes[i].x) * 0.01; // pull to center
            let fy = (center.y - nodes[i].y) * 0.01;

            for (let j = 0; j < nodes.length; j++) {
                if (i === j) continue;
                let dx = nodes[i].x - nodes[j].x;
                let dy = nodes[i].y - nodes[j].y;
                let dist = Math.sqrt(dx * dx + dy * dy) || 1;
                
                // Repulsion
                fx += (dx / dist) * (rep / (dist * dist));
                fy += (dy / dist) * (rep / (dist * dist));

                // Attraction for edges
                let isConnected = false;
                if (nodes[i].type === 'Process' && nodes[j].ref && nodes[i].ref.waitingFor === nodes[j].id) isConnected = true;
                if (nodes[i].type === 'Process' && nodes[i].ref.holding.has(nodes[j].id)) isConnected = true;

                if (isConnected) {
                    let idealDist = 150;
                    let pull = (idealDist - dist) * k;
                    fx -= (dx / dist) * pull;
                    fy -= (dy / dist) * pull;
                }
            }

            nodes[i].vx = (nodes[i].vx + fx) * damping;
            nodes[i].vy = (nodes[i].vy + fy) * damping;
        }

        for (let node of nodes) {
            node.x += node.vx;
            node.y += node.vy;
            // Bound
            node.x = Math.max(30, Math.min(this.canvas.width - 30, node.x));
            node.y = Math.max(30, Math.min(this.canvas.height - 30, node.y));
        }
    }

    draw() {
        this.updateNodes();
        this.applyForces();

        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

        // Draw edges
        this.drawEdges();

        // Draw data flow particles
        this.drawParticles();

        // Draw nodes
        this.drawNodes();
        
        requestAnimationFrame(() => this.draw());
    }

    drawEdges() {
        this.ctx.lineWidth = 2;
        
        this.sim.processes.forEach(p => {
            const pNode = this.nodes.get(p.id);
            if (!pNode) return;

            // Holding resources (Process -> Resource)
            p.holding.forEach(resId => {
                const rNode = this.nodes.get(resId);
                if (rNode) {
                    this.drawArrow(pNode.x, pNode.y, rNode.x, rNode.y, '#4caf50');
                }
            });

            // Waiting for resources (Process -> Resource)
            if (p.waitingFor) {
                const rNode = this.nodes.get(p.waitingFor);
                if (rNode) {
                    this.drawArrow(pNode.x, pNode.y, rNode.x, rNode.y, '#ff9800', true);
                }
            }
        });
    }

    drawArrow(fromx, fromy, tox, toy, color, dashed = false) {
        this.ctx.beginPath();
        if (dashed) this.ctx.setLineDash([5, 5]);
        else this.ctx.setLineDash([]);
        
        this.ctx.moveTo(fromx, fromy);
        this.ctx.lineTo(tox, toy);
        this.ctx.strokeStyle = color;
        this.ctx.stroke();
        this.ctx.setLineDash([]);
    }

    spawnParticles() {
        this.sim.resources.forEach(res => {
            if ((res.type === 'Pipe' || res.type === 'MessageQueue') && res.dataFlowEvents.length > 0) {
                while(res.dataFlowEvents.length > 0) {
                    const evt = res.dataFlowEvents.shift();
                    const fromNode = this.nodes.get(evt.from);
                    const toNode = this.nodes.get(evt.to);
                    if (fromNode && toNode) {
                        this.particles.push({
                            x: fromNode.x, y: fromNode.y,
                            tx: toNode.x, ty: toNode.y,
                            progress: 0,
                            data: evt.data
                        });
                    }
                }
            }
        });
    }

    drawParticles() {
        this.spawnParticles();
        this.ctx.fillStyle = '#00bcd4';
        
        for (let i = this.particles.length - 1; i >= 0; i--) {
            let p = this.particles[i];
            p.progress += 0.05;
            
            if (p.progress >= 1) {
                this.particles.splice(i, 1);
                continue;
            }

            const x = p.x + (p.tx - p.x) * p.progress;
            const y = p.y + (p.ty - p.y) * p.progress;

            this.ctx.beginPath();
            this.ctx.arc(x, y, 5, 0, Math.PI * 2);
            this.ctx.fill();
        }
    }

    drawNodes() {
        const issues = this.analyzer.issues;
        const problemNodes = new Set();
        issues.forEach(i => i.nodes.forEach(n => problemNodes.add(n)));

        Array.from(this.nodes.values()).forEach(n => {
            const hasIssue = problemNodes.has(n.id);
            let fillColor = '#2196f3'; // Default blue

            if (n.type !== 'Process') fillColor = '#9c27b0'; // Purple for resources
            
            if (n.ref.state === 'WAITING') fillColor = '#ff9800'; // Orange
            if (n.ref.state === 'TERMINATED') fillColor = '#9e9e9e'; // Grey
            
            if (hasIssue) fillColor = '#f44336'; // Red for deadlocks/race conditions
            
            this.ctx.fillStyle = fillColor;
            this.ctx.strokeStyle = '#fff';
            this.ctx.lineWidth = 2;

            this.ctx.beginPath();
            if (n.type === 'Process') {
                this.ctx.arc(n.x, n.y, 25, 0, Math.PI * 2);
            } else {
                this.ctx.rect(n.x - 25, n.y - 25, 50, 50);
            }
            this.ctx.fill();
            this.ctx.stroke();

            // Label
            this.ctx.fillStyle = '#fff';
            this.ctx.font = '12px Arial';
            this.ctx.textAlign = 'center';
            this.ctx.textBaseline = 'middle';
            this.ctx.fillText(n.ref.name, n.x, n.y);
            
            // Sub label (state or buffer size)
            this.ctx.font = '10px Arial';
            let sub = '';
            if (n.type === 'Process') sub = n.ref.state;
            if (n.type === 'Pipe') sub = `${n.ref.buffer.length}/${n.ref.capacity}`;
            if (n.type === 'MessageQueue') sub = `${n.ref.messages.length}/${n.ref.capacity}`;
            if (n.type === 'Mutex') sub = n.ref.lockedBy ? `Locked` : 'Free';
            this.ctx.fillText(sub, n.x, n.y + 15);
        });
    }

    start() {
        this.draw();
    }
}
