// Simple Anomaly – a tiny game in the style of "Carrion", written to be easy to read.
// You are a red blob (the anomaly). Move with WASD or the arrow keys.
// Your tentacles grab nearby people. Every person you eat makes you bigger.
//
// Everything is built from a few small classes:
//   Game      – holds everything and runs the loop
//   Anomaly   – the player blob
//   Tentacle  – one arm of the blob
//   Person    – somebody walking around who runs away from you
// Only simple numbers (int / float) and arrays are used. No libraries.

// ---------------------------------------------------------------- settings
const WIDTH = 640;           // size of the game area in pixels
const HEIGHT = 400;
const PEOPLE_COUNT = 8;      // how many people walk around at the same time
const START_SIZE = 14;       // radius of the anomaly at the start

// ---------------------------------------------------------------- Person
class Person {
  constructor() {
    // start somewhere random
    this.x = Math.random() * WIDTH;
    this.y = Math.random() * HEIGHT;
    this.speed = 0.6 + Math.random() * 0.6;    // walking speed
    this.angle = Math.random() * Math.PI * 2;  // the direction they walk in
    this.scared = false;                       // true when the anomaly is close
  }

  // move one step; "anomaly" is passed in so the person can run away from it
  update(anomaly) {
    const dx = this.x - anomaly.x;
    const dy = this.y - anomaly.y;
    const distance = Math.sqrt(dx * dx + dy * dy);

    this.scared = distance < 120;
    if (this.scared) {
      // run straight away from the anomaly, a bit faster than normal
      this.angle = Math.atan2(dy, dx);
      this.x += Math.cos(this.angle) * this.speed * 1.6;
      this.y += Math.sin(this.angle) * this.speed * 1.6;
    } else {
      // walk around and turn a little now and then
      if (Math.random() < 0.02) this.angle += (Math.random() - 0.5) * 2;
      this.x += Math.cos(this.angle) * this.speed;
      this.y += Math.sin(this.angle) * this.speed;
    }

    // bounce off the walls
    if (this.x < 5 || this.x > WIDTH - 5) this.angle = Math.PI - this.angle;
    if (this.y < 5 || this.y > HEIGHT - 5) this.angle = -this.angle;
    this.x = Math.max(5, Math.min(WIDTH - 5, this.x));
    this.y = Math.max(5, Math.min(HEIGHT - 5, this.y));
  }

  draw(ctx) {
    // a person is just a small rectangle: white when calm, yellow when scared
    ctx.fillStyle = this.scared ? '#ffd84a' : '#e8e8e8';
    ctx.fillRect(this.x - 3, this.y - 6, 6, 12);
  }
}

// ---------------------------------------------------------------- Tentacle
class Tentacle {
  constructor(angle) {
    this.angle = angle;   // the direction this arm points out of the blob
    this.length = 0;      // how far the arm is stretched right now
    this.target = null;   // the person the arm is reaching for (or null)
  }

  // reach for a target if there is one, otherwise wiggle a little
  update(anomaly, time) {
    let wantedLength = anomaly.size * 1.4 + Math.sin(time * 0.1 + this.angle * 3) * 4;
    if (this.target !== null) {
      const dx = this.target.x - anomaly.x;
      const dy = this.target.y - anomaly.y;
      this.angle = Math.atan2(dy, dx);
      wantedLength = Math.sqrt(dx * dx + dy * dy);
    }
    // move the length slowly towards the wanted length (looks smooth)
    this.length += (wantedLength - this.length) * 0.2;
  }

  draw(ctx, anomaly) {
    const endX = anomaly.x + Math.cos(this.angle) * this.length;
    const endY = anomaly.y + Math.sin(this.angle) * this.length;
    ctx.strokeStyle = '#8b1e2d';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(anomaly.x, anomaly.y);
    ctx.lineTo(endX, endY);
    ctx.stroke();
  }
}

// ---------------------------------------------------------------- Anomaly
class Anomaly {
  constructor() {
    this.x = WIDTH / 2;
    this.y = HEIGHT / 2;
    this.size = START_SIZE;   // radius; grows when eating
    this.speed = 2.2;
    this.eaten = 0;           // score
    this.tentacles = [];
    for (let i = 0; i < 6; i++) {
      // 6 arms spread evenly around the blob
      this.tentacles.push(new Tentacle(i * Math.PI * 2 / 6));
    }
  }

  // "keys" says which arrow / WASD keys are held down right now
  update(keys, people, time) {
    if (keys.left) this.x -= this.speed;
    if (keys.right) this.x += this.speed;
    if (keys.up) this.y -= this.speed;
    if (keys.down) this.y += this.speed;
    this.x = Math.max(this.size, Math.min(WIDTH - this.size, this.x));
    this.y = Math.max(this.size, Math.min(HEIGHT - this.size, this.y));

    // the grab range grows with the blob
    const grabRange = this.size * 4;

    // give each free tentacle the closest person in range
    for (const tentacle of this.tentacles) {
      if (tentacle.target !== null && !people.includes(tentacle.target)) tentacle.target = null;
      if (tentacle.target === null) {
        for (const person of people) {
          if (this.distanceTo(person) < grabRange && !this.isTargeted(person)) {
            tentacle.target = person;
            break;
          }
        }
      }
      tentacle.update(this, time);
    }

    // eat everybody who is touching the blob
    for (let i = people.length - 1; i >= 0; i--) {
      if (this.distanceTo(people[i]) < this.size + 4) {
        people.splice(i, 1);   // remove the person from the list
        this.eaten += 1;
        this.size += 1.5;      // grow!
      }
    }
  }

  distanceTo(person) {
    const dx = person.x - this.x;
    const dy = person.y - this.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  // true if any tentacle already reaches for this person
  isTargeted(person) {
    for (const tentacle of this.tentacles) {
      if (tentacle.target === person) return true;
    }
    return false;
  }

  draw(ctx, time) {
    for (const tentacle of this.tentacles) tentacle.draw(ctx, this);
    // the body "breathes": its radius goes a bit up and down
    const breathing = Math.sin(time * 0.08) * 1.5;
    ctx.fillStyle = '#c0283c';
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.size + breathing, 0, Math.PI * 2);
    ctx.fill();
    // a darker core in the middle
    ctx.fillStyle = '#5a0f1a';
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.size * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ---------------------------------------------------------------- Game
class Game {
  constructor(canvas) {
    this.ctx = canvas.getContext('2d');
    this.anomaly = new Anomaly();
    this.people = [];
    this.time = 0;   // counts frames
    this.keys = { left: false, right: false, up: false, down: false };
    for (let i = 0; i < PEOPLE_COUNT; i++) this.people.push(new Person());
    this.listenToKeys();
  }

  listenToKeys() {
    // map keyboard keys to our four directions
    const names = {
      ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right',
      ArrowUp: 'up', w: 'up', ArrowDown: 'down', s: 'down'
    };
    window.addEventListener('keydown', (event) => {
      const name = names[event.key] || names[event.key.toLowerCase()];
      if (name) { this.keys[name] = true; event.preventDefault(); }
    });
    window.addEventListener('keyup', (event) => {
      const name = names[event.key] || names[event.key.toLowerCase()];
      if (name) this.keys[name] = false;
    });
  }

  update() {
    this.time += 1;
    for (const person of this.people) person.update(this.anomaly);
    this.anomaly.update(this.keys, this.people, this.time);
    // keep the room full: a new person walks in when one was eaten
    while (this.people.length < PEOPLE_COUNT) this.people.push(new Person());
  }

  draw() {
    const ctx = this.ctx;
    ctx.fillStyle = '#121418';                 // floor
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    for (const person of this.people) person.draw(ctx);
    this.anomaly.draw(ctx, this.time);
    ctx.fillStyle = '#ffffff';                 // score in the corner
    ctx.font = '16px monospace';
    ctx.fillText('Eaten: ' + this.anomaly.eaten, 10, 22);
  }

  // one frame: update, draw, then ask the browser for the next frame
  loop() {
    this.update();
    this.draw();
    requestAnimationFrame(() => this.loop());
  }
}

// ---------------------------------------------------------------- start
const game = new Game(document.getElementById('game'));
game.loop();
