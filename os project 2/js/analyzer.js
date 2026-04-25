// js/analyzer.js

class Analyzer {
    constructor(simulation) {
        this.sim = simulation;
        this.issues = []; // List of detected issues
    }

    analyze() {
        this.issues = [];
        this.detectDeadlocks();
        this.detectRaceConditions();
        this.detectBottlenecks();
        return this.issues;
    }

    detectDeadlocks() {
        // Build wait-for graph
        // Process -> waits for -> Mutex -> held by -> Process
        const graph = new Map(); // Map process ID to process ID it's waiting for

        this.sim.processes.forEach(p => {
            if (p.waitingFor) {
                const res = this.sim.resources.get(p.waitingFor);
                if (res && res.type === 'Mutex' && res.lockedBy) {
                    graph.set(p.id, res.lockedBy);
                }
            }
        });

        // Detect cycles in directed graph
        const visited = new Set();
        const recursionStack = new Set();

        const isCyclic = (node) => {
            visited.add(node);
            recursionStack.add(node);

            const nextNode = graph.get(node);
            if (nextNode) {
                if (!visited.has(nextNode)) {
                    if (isCyclic(nextNode)) return true;
                } else if (recursionStack.has(nextNode)) {
                    // Cycle detected!
                    this.issues.push({
                        type: 'DEADLOCK',
                        message: `Deadlock detected involving processes in cycle!`,
                        nodes: [node, nextNode] // Just returning the edge of cycle for simplicity
                    });
                    this.sim.logEvent(`ERROR: Deadlock detected involving process ${node}!`, 'error');
                    return true;
                }
            }
            recursionStack.delete(node);
            return false;
        };

        this.sim.processes.forEach(p => {
            if (!visited.has(p.id)) {
                isCyclic(p.id);
            }
        });
    }

    detectRaceConditions() {
        this.sim.resources.forEach(res => {
            if (res.type === 'SharedMemory') {
                const recentAccesses = res.accessLog.filter(log => log.time === this.sim.clock);
                
                // If more than 1 access in the exact same tick, and at least one is a WRITE
                if (recentAccesses.length > 1) {
                    const hasWrite = recentAccesses.some(log => log.op === 'WRITE');
                    if (hasWrite) {
                        const procIds = [...new Set(recentAccesses.map(log => log.procId))];
                        if (procIds.length > 1) { // Accessed by multiple different processes simultaneously
                            this.issues.push({
                                type: 'RACE_CONDITION',
                                message: `Race condition in Shared Memory ${res.name}`,
                                nodes: [res.id, ...procIds]
                            });
                            this.sim.logEvent(`ERROR: Race condition detected on ${res.name}!`, 'error');
                        }
                    }
                }
            }
        });
    }

    detectBottlenecks() {
        this.sim.resources.forEach(res => {
            if (res.type === 'Pipe') {
                if (res.buffer.length >= res.capacity * 0.8) { // 80% full
                    this.issues.push({
                        type: 'BOTTLENECK',
                        message: `Pipe ${res.name} is nearly full! Bottleneck warning.`,
                        nodes: [res.id]
                    });
                    this.sim.logEvent(`WARNING: Pipe ${res.name} bottleneck detected.`, 'warning');
                }
            }
        });
    }
}
