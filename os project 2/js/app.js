// js/app.js


let sim, analyzer, visualizer;
let simulationInterval = null;
let speed = 1000;

function init() {
    sim = new Simulation();
    analyzer = new Analyzer(sim);
    visualizer = new Visualizer('simCanvas', sim, analyzer);

    // Bind log handler
    const logPanel = document.getElementById('logPanel');
    sim.onLog = (event) => {
        const div = document.createElement('div');
        div.className = `log-entry ${event.type}`;
        div.innerText = `[T=${event.time}] ${event.message}`;
        logPanel.appendChild(div);
        logPanel.scrollTop = logPanel.scrollHeight;
    };

    visualizer.start();
    updateIssuesList();
    setupDynamicUI();
}

function updateTargetDropdown() {
    const procTarget = document.getElementById('procTarget');
    procTarget.innerHTML = '<option value="">-- Target Resource (Optional) --</option>';
    sim.resources.forEach(res => {
        const opt = document.createElement('option');
        opt.value = res.id;
        opt.innerText = `${res.name} (${res.type})`;
        procTarget.appendChild(opt);
    });
}

function setupDynamicUI() {
    let procCount = 1;

    // Real-time Validation for Resources
    const resCapacityInput = document.getElementById('resCapacity');
    const resNameInput = document.getElementById('resName');
    const resError = document.getElementById('resError');

    resCapacityInput.addEventListener('input', () => {
        if (resCapacityInput.value && parseInt(resCapacityInput.value) <= 0) {
            resCapacityInput.classList.add('error');
            resError.innerText = 'Capacity must be greater than 0.';
        } else {
            resCapacityInput.classList.remove('error');
            resError.innerText = '';
        }
    });

    resNameInput.addEventListener('input', () => {
        if (resNameInput.value.length > 20) {
            resNameInput.classList.add('error');
            resError.innerText = 'Name cannot exceed 20 characters.';
        } else {
            resNameInput.classList.remove('error');
            resError.innerText = '';
        }
    });

    document.getElementById('btnAddResource').onclick = () => {
        const type = document.getElementById('resType').value;
        const nameInput = resNameInput.value.trim();
        const capInput = resCapacityInput.value;

        // Block if there are validation errors
        if (resCapacityInput.classList.contains('error') || resNameInput.classList.contains('error')) {
            return;
        }

        const name = nameInput || `${type} ${resCount++}`;
        const capacity = capInput ? parseInt(capInput) : 5; // Intelligent default
        const id = `res_${Date.now()}_${Math.floor(Math.random() * 1000)}`;

        let res;
        if (type === 'Mutex') res = new Mutex(id, name);
        else if (type === 'Pipe') res = new Pipe(id, name, capacity);
        else if (type === 'MessageQueue') res = new MessageQueue(id, name, capacity);
        else if (type === 'SharedMemory') res = new SharedMemory(id, name);

        sim.addResource(res);
        visualizer.updateNodes();
        updateTargetDropdown();
        
        // Reset inputs
        resNameInput.value = '';
        resCapacityInput.value = '';
        resError.innerText = '';
    };

    // Real-time Validation for Processes
    const procNameInput = document.getElementById('procName');
    const procError = document.getElementById('procError');

    procNameInput.addEventListener('input', () => {
        if (procNameInput.value.length > 20) {
            procNameInput.classList.add('error');
            procError.innerText = 'Process Name cannot exceed 20 characters.';
        } else {
            procNameInput.classList.remove('error');
            procError.innerText = '';
        }
    });

    document.getElementById('btnAddProcess').onclick = () => {
        const nameInput = procNameInput.value.trim();
        const type = document.getElementById('procType').value;
        const targetId = document.getElementById('procTarget').value;

        if (procNameInput.classList.contains('error')) {
            return;
        }

        const name = nameInput || `Process ${procCount++}`;
        const id = `proc_${Date.now()}_${Math.floor(Math.random() * 1000)}`;

        const p = new Process(id, name);

        // Assign instructions based on behavior template
        if (type === 'Custom') {
            p.instructions = Array(5).fill(() => { return true; /* idle */ });
        } else if (type === 'Producer') {
            if (targetId && sim.resources.has(targetId)) {
                const target = sim.resources.get(targetId);
                if (target.type === 'Pipe') {
                    p.instructions = Array(20).fill(() => target.write(p, 'Data'));
                } else if (target.type === 'MessageQueue') {
                    p.instructions = Array(20).fill(() => target.send(p, 'Msg'));
                } else if (target.type === 'SharedMemory') {
                    p.instructions = Array(20).fill(() => { target.write(p, 'x', Math.random()); return true; });
                } else if (target.type === 'Mutex') {
                    p.instructions = [
                        () => target.acquire(p),
                        () => { return true; },
                        () => target.release(p)
                    ];
                }
            } else {
                p.instructions = Array(5).fill(() => { return true; });
            }
        } else if (type === 'Consumer') {
            if (targetId && sim.resources.has(targetId)) {
                const target = sim.resources.get(targetId);
                if (target.type === 'Pipe') {
                    p.instructions = Array(20).fill(() => target.read(p));
                } else if (target.type === 'MessageQueue') {
                    p.instructions = Array(20).fill(() => target.receive(p));
                } else if (target.type === 'SharedMemory') {
                    p.instructions = Array(20).fill(() => { target.read(p, 'x'); return true; });
                } else if (target.type === 'Mutex') {
                    p.instructions = [
                        () => target.acquire(p),
                        () => { return true; },
                        () => target.release(p)
                    ];
                }
            } else {
                p.instructions = Array(5).fill(() => { return true; });
            }
        }

        sim.addProcess(p);
        visualizer.updateNodes();
        procNameInput.value = '';
        procError.innerText = '';
    };

    // Preset Level Handler
    document.getElementById('presetLevel').onchange = (e) => {
        const level = e.target.value;
        const capInput = document.getElementById('resCapacity');
        const targetSelect = document.getElementById('procTarget');
        
        if (level === 'Beginner') {
            capInput.disabled = true;
            capInput.value = ''; // Force defaults
            capInput.placeholder = 'Auto-managed Capacity';
        } else {
            capInput.disabled = false;
            capInput.placeholder = 'Capacity / Size (Default: 5)';
        }
    };
}

function updateIssuesList() {
    const issuesList = document.getElementById('issuesList');
    issuesList.innerHTML = '';
    analyzer.issues.forEach(issue => {
        const li = document.createElement('li');
        li.className = `issue ${issue.type.toLowerCase()}`;
        li.innerText = issue.message;
        issuesList.appendChild(li);
    });
}

function tick() {
    sim.step();
    analyzer.analyze();
    updateIssuesList();
}

// UI Controls
document.getElementById('btnStart').onclick = () => {
    if (!simulationInterval) {
        simulationInterval = setInterval(tick, speed);
    }
};

document.getElementById('btnPause').onclick = () => {
    if (simulationInterval) {
        clearInterval(simulationInterval);
        simulationInterval = null;
    }
};

document.getElementById('btnStep').onclick = () => {
    if (!simulationInterval) tick();
};

document.getElementById('speedRange').oninput = (e) => {
    speed = 2000 - e.target.value; // reverse map: higher slider value = lower ms
    if (simulationInterval) {
        clearInterval(simulationInterval);
        simulationInterval = setInterval(tick, speed);
    }
};

document.getElementById('btnClearAll').onclick = () => {
    if (simulationInterval) {
        clearInterval(simulationInterval);
        simulationInterval = null;
    }
    sim = new Simulation();
    analyzer = new Analyzer(sim);
    visualizer.sim = sim;
    visualizer.analyzer = analyzer;
    visualizer.nodes.clear();
    visualizer.particles = [];
    document.getElementById('logPanel').innerHTML = '';
    updateTargetDropdown();
    updateIssuesList();
    
    // Re-bind log handler
    const logPanel = document.getElementById('logPanel');
    sim.onLog = (event) => {
        const div = document.createElement('div');
        div.className = `log-entry ${event.type}`;
        div.innerText = `[T=${event.time}] ${event.message}`;
        logPanel.appendChild(div);
        logPanel.scrollTop = logPanel.scrollHeight;
    };
};

document.getElementById('btnInjectFault').onclick = () => {
    // Select a random running or waiting process and kill it
    const runningProcs = Array.from(sim.processes.values()).filter(p => p.state !== 'TERMINATED');
    if (runningProcs.length > 0) {
        const p = runningProcs[Math.floor(Math.random() * runningProcs.length)];
        p.state = 'TERMINATED';
        // Drop all held resources
        for (let resId of p.holding) {
            const res = sim.resources.get(resId);
            if (res && res.release) res.release(p);
        }
        p.holding.clear();
        p.waitingFor = null;
        sim.logEvent(`FAULT INJECTED: Process ${p.name} unexpectedly crashed!`, 'error');
        visualizer.draw(); // Force update colors
    } else {
        sim.logEvent(`FAULT INJECTED: No running processes to crash.`, 'warning');
    }
};

// Scenario Generators
document.getElementById('btnScenarioDeadlock').onclick = () => {
    sim = new Simulation();
    analyzer = new Analyzer(sim);
    visualizer.sim = sim;
    visualizer.analyzer = analyzer;
    visualizer.nodes.clear();
    document.getElementById('logPanel').innerHTML = '';

    const m1 = new Mutex('m1', 'Mutex 1');
    const m2 = new Mutex('m2', 'Mutex 2');
    sim.addResource(m1);
    sim.addResource(m2);

    const p1 = new Process('p1', 'Process A');
    p1.instructions = [
        () => m1.acquire(p1),
        () => { /* fake work */ },
        () => m2.acquire(p1),
        () => m2.release(p1),
        () => m1.release(p1)
    ];

    const p2 = new Process('p2', 'Process B');
    // B tries to get m2, then m1 (opposite order -> deadlock)
    p2.instructions = [
        () => m2.acquire(p2),
        () => { /* fake work */ },
        () => m1.acquire(p2),
        () => m1.release(p2),
        () => m2.release(p2)
    ];

    sim.addProcess(p1);
    sim.addProcess(p2);
    
    // Bind log handler
    const logPanel = document.getElementById('logPanel');
    sim.onLog = (event) => {
        const div = document.createElement('div');
        div.className = `log-entry ${event.type}`;
        div.innerText = `[T=${event.time}] ${event.message}`;
        logPanel.appendChild(div);
        logPanel.scrollTop = logPanel.scrollHeight;
    };
    updateTargetDropdown();
};

document.getElementById('btnScenarioRace').onclick = () => {
    sim = new Simulation();
    analyzer = new Analyzer(sim);
    visualizer.sim = sim;
    visualizer.analyzer = analyzer;
    visualizer.nodes.clear();
    document.getElementById('logPanel').innerHTML = '';

    const sm = new SharedMemory('sm1', 'Shared DB');
    sim.addResource(sm);

    const p1 = new Process('p1', 'Writer 1');
    p1.instructions = [
        () => { sm.write(p1, 'x', 1); return true; },
        () => { sm.write(p1, 'x', 2); return true; }
    ];

    const p2 = new Process('p2', 'Writer 2');
    p2.instructions = [
        () => { sm.write(p2, 'x', 3); return true; },
        () => { sm.write(p2, 'x', 4); return true; }
    ];

    sim.addProcess(p1);
    sim.addProcess(p2);

    const logPanel = document.getElementById('logPanel');
    sim.onLog = (event) => {
        const div = document.createElement('div');
        div.className = `log-entry ${event.type}`;
        div.innerText = `[T=${event.time}] ${event.message}`;
        logPanel.appendChild(div);
        logPanel.scrollTop = logPanel.scrollHeight;
    };
    updateTargetDropdown();
};

document.getElementById('btnScenarioPipe').onclick = () => {
    sim = new Simulation();
    analyzer = new Analyzer(sim);
    visualizer.sim = sim;
    visualizer.analyzer = analyzer;
    visualizer.nodes.clear();
    document.getElementById('logPanel').innerHTML = '';

    const pipe = new Pipe('pipe1', 'Data Stream', 3);
    sim.addResource(pipe);

    const producer = new Process('prod', 'Producer');
    // Producer writes continuously without pause
    producer.instructions = Array(10).fill(() => pipe.write(producer, 'Data'));

    const consumer = new Process('cons', 'Consumer');
    // Consumer reads slowly (pauses)
    consumer.instructions = [
        () => pipe.read(consumer),
        () => { /* pause */ return true; },
        () => { /* pause */ return true; },
        () => pipe.read(consumer)
    ];

    sim.addProcess(producer);
    sim.addProcess(consumer);
    
    const logPanel = document.getElementById('logPanel');
    sim.onLog = (event) => {
        const div = document.createElement('div');
        div.className = `log-entry ${event.type}`;
        div.innerText = `[T=${event.time}] ${event.message}`;
        logPanel.appendChild(div);
        logPanel.scrollTop = logPanel.scrollHeight;
    };
    updateTargetDropdown();
};

window.onload = init;
