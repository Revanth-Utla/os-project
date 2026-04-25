// js/simulation.js

class Simulation {
    constructor() {
        this.processes = new Map();
        this.resources = new Map(); // Mutexes, Semaphores, Pipes, MQs, SharedMemory
        this.clock = 0;
        this.events = []; // For logging
    }

    addProcess(process) {
        this.processes.set(process.id, process);
        process.sim = this;
    }

    addResource(resource) {
        this.resources.set(resource.id, resource);
        resource.sim = this;
    }

    logEvent(message, type = 'info') {
        const event = { time: this.clock, message, type };
        this.events.push(event);
        if (this.onLog) this.onLog(event);
    }

    step() {
        this.clock++;
        // First, check resources for any unblocking logic
        this.resources.forEach(res => {
            if (res.step) res.step();
        });

        // Next, step processes
        this.processes.forEach(p => {
            if (p.state !== 'TERMINATED') {
                p.step();
            }
        });
    }
}

class Process {
    constructor(id, name) {
        this.id = id;
        this.name = name;
        this.state = 'READY'; // READY, RUNNING, WAITING, TERMINATED
        this.waitingFor = null; // Resource ID it's waiting for
        this.holding = new Set(); // Resource IDs it holds
        this.instructions = []; // List of functions to execute
        this.pc = 0; // Program counter
        this.sim = null;
    }

    step() {
        if (this.state === 'WAITING' || this.state === 'TERMINATED') return;

        if (this.pc < this.instructions.length) {
            this.state = 'RUNNING';
            const instr = this.instructions[this.pc];
            const result = instr();
            
            // If instruction returns false, it's blocked (e.g. waiting for Mutex)
            if (result !== false) {
                this.pc++;
            }
        } else {
            this.state = 'TERMINATED';
            // Auto release held resources on termination
            for (let resId of this.holding) {
                const res = this.sim.resources.get(resId);
                if (res && res.release) res.release(this);
            }
            this.holding.clear();
            this.sim.logEvent(`Process ${this.name} terminated.`, 'info');
        }
    }
}

class Mutex {
    constructor(id, name) {
        this.id = id;
        this.name = name;
        this.type = 'Mutex';
        this.lockedBy = null; // Process ID
        this.waitQueue = []; // Process IDs
        this.sim = null;
    }

    acquire(process) {
        if (this.lockedBy === null) {
            this.lockedBy = process.id;
            process.holding.add(this.id);
            process.state = 'RUNNING';
            process.waitingFor = null;
            this.sim.logEvent(`Process ${process.name} acquired Mutex ${this.name}.`, 'info');
            return true; // Success
        } else if (this.lockedBy === process.id) {
            return true; // Already holds it
        } else {
            if (!this.waitQueue.includes(process.id)) {
                this.waitQueue.push(process.id);
            }
            process.state = 'WAITING';
            process.waitingFor = this.id;
            this.sim.logEvent(`Process ${process.name} waiting for Mutex ${this.name}.`, 'warning');
            return false; // Blocked
        }
    }

    release(process) {
        if (this.lockedBy === process.id) {
            this.lockedBy = null;
            process.holding.delete(this.id);
            this.sim.logEvent(`Process ${process.name} released Mutex ${this.name}.`, 'info');
            
            // Wake up next
            if (this.waitQueue.length > 0) {
                const nextId = this.waitQueue.shift();
                const nextProc = this.sim.processes.get(nextId);
                if (nextProc) {
                    this.lockedBy = nextProc.id;
                    nextProc.holding.add(this.id);
                    nextProc.state = 'READY';
                    nextProc.waitingFor = null;
                    this.sim.logEvent(`Process ${nextProc.name} woke up and acquired Mutex ${this.name}.`, 'info');
                }
            }
        }
    }
}

class Pipe {
    constructor(id, name, capacity = 5) {
        this.id = id;
        this.name = name;
        this.type = 'Pipe';
        this.capacity = capacity;
        this.buffer = [];
        this.sim = null;
        this.dataFlowEvents = []; // For visualization
    }

    write(process, data) {
        if (this.buffer.length < this.capacity) {
            this.buffer.push(data);
            this.sim.logEvent(`Process ${process.name} wrote to Pipe ${this.name}.`, 'info');
            this.dataFlowEvents.push({ from: process.id, to: this.id, data });
            process.state = 'RUNNING';
            process.waitingFor = null;
            return true;
        } else {
            process.state = 'WAITING';
            process.waitingFor = this.id;
            this.sim.logEvent(`Process ${process.name} blocked writing to full Pipe ${this.name}.`, 'warning');
            return false; // Blocked
        }
    }

    read(process) {
        if (this.buffer.length > 0) {
            const data = this.buffer.shift();
            this.sim.logEvent(`Process ${process.name} read from Pipe ${this.name}.`, 'info');
            this.dataFlowEvents.push({ from: this.id, to: process.id, data });
            process.state = 'RUNNING';
            process.waitingFor = null;
            return true;
        } else {
            process.state = 'WAITING';
            process.waitingFor = this.id;
            this.sim.logEvent(`Process ${process.name} blocked reading from empty Pipe ${this.name}.`, 'warning');
            return false; // Blocked
        }
    }
    
    step() {
        // Clear data flow events every tick after visualization reads them
        // Handled by visualizer usually, but we keep it clean.
    }
}

class MessageQueue {
    constructor(id, name, capacity = 10) {
        this.id = id;
        this.name = name;
        this.type = 'MessageQueue';
        this.capacity = capacity;
        this.messages = [];
        this.sim = null;
        this.dataFlowEvents = []; // For visualization
    }

    send(process, message) {
        if (this.messages.length < this.capacity) {
            this.messages.push(message);
            this.sim.logEvent(`Process ${process.name} sent message to MQ ${this.name}.`, 'info');
            this.dataFlowEvents.push({ from: process.id, to: this.id, data: message });
            process.state = 'RUNNING';
            process.waitingFor = null;
            return true;
        } else {
            process.state = 'WAITING';
            process.waitingFor = this.id;
            this.sim.logEvent(`Process ${process.name} blocked sending to full MQ ${this.name}.`, 'warning');
            return false;
        }
    }

    receive(process) {
        if (this.messages.length > 0) {
            const msg = this.messages.shift();
            this.sim.logEvent(`Process ${process.name} received from MQ ${this.name}.`, 'info');
            this.dataFlowEvents.push({ from: this.id, to: process.id, data: msg });
            process.state = 'RUNNING';
            process.waitingFor = null;
            return true;
        } else {
            process.state = 'WAITING';
            process.waitingFor = this.id;
            this.sim.logEvent(`Process ${process.name} blocked receiving from empty MQ ${this.name}.`, 'warning');
            return false;
        }
    }
    
    step() {
    }
}

class SharedMemory {
    constructor(id, name) {
        this.id = id;
        this.name = name;
        this.type = 'SharedMemory';
        this.data = {};
        this.accessLog = []; // Tracks access for race condition detection
        this.sim = null;
    }

    read(process, key) {
        this.accessLog.push({ procId: process.id, op: 'READ', time: this.sim.clock });
        this.sim.logEvent(`Process ${process.name} read SM ${this.name} key ${key}.`, 'info');
        return this.data[key];
    }

    write(process, key, value) {
        this.accessLog.push({ procId: process.id, op: 'WRITE', time: this.sim.clock });
        this.data[key] = value;
        this.sim.logEvent(`Process ${process.name} wrote SM ${this.name} key ${key}.`, 'info');
    }
    
    step() {
        // Clear old access logs to avoid memory leak, only keep recent for race condition checks
        this.accessLog = this.accessLog.filter(log => this.sim.clock - log.time < 2);
    }
}


