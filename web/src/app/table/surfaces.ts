import { CanvasTexture, MirroredRepeatWrapping, RepeatWrapping, SRGBColorSpace } from 'three';
import { randomizer } from './random';

type Pen = CanvasRenderingContext2D;

export function painted(width: number, height: number, paint: (pen: Pen) => void): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext('2d');
  if (pen) paint(pen);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function board(pen: Pen, next: () => number, width: number, top: number, height: number): void {
  const [hue, light] = [23 + next() * 7, 21 + next() * 9];
  pen.fillStyle = `hsl(${hue} ${36 + next() * 12}% ${light}%)`;
  pen.fillRect(0, top, width, height);
  for (let grain = 0; grain < 90; grain++) {
    const y = top + next() * height;
    const bend = (next() - 0.5) * 16;
    pen.strokeStyle = next() > 0.42 ? `rgb(28 12 4 / ${next() * 0.3})` : `rgb(232 170 98 / ${next() * 0.16})`;
    pen.lineWidth = 0.6 + next() * 2.4;
    pen.beginPath();
    pen.moveTo(0, y);
    pen.bezierCurveTo(width * 0.3, y + bend, width * 0.65, y - bend, width, y + bend * 0.4);
    pen.stroke();
  }
  for (let knot = 0; knot < 2; knot++) {
    const [x, y, size] = [next() * width, top + height * (0.25 + next() * 0.5), 7 + next() * 12];
    for (let ring = 5; ring > 0; ring--) {
      pen.strokeStyle = `rgb(24 9 3 / ${0.5 - ring * 0.07})`;
      pen.lineWidth = 2.2;
      pen.beginPath();
      pen.ellipse(x, y, size * ring * 0.62, size * ring * 0.24, 0, 0, Math.PI * 2);
      pen.stroke();
    }
  }
}

function glassMark(pen: Pen, next: () => number, x: number, y: number, radius: number): void {
  for (let pass = 0; pass < 3; pass++) {
    const start = next() * Math.PI * 2;
    pen.strokeStyle = pass === 1 ? 'rgb(246 206 150 / 0.3)' : `rgb(22 8 2 / ${0.24 + next() * 0.2})`;
    pen.lineWidth = 2 + next() * 6;
    pen.beginPath();
    pen.arc(x + next() * 3, y + next() * 3, radius + pass * 2.4, start, start + 3.6 + next() * 2.6);
    pen.stroke();
  }
}

export function wornWood(): CanvasTexture {
  const [width, height, boards] = [2048, 1408, 9];
  const texture = painted(width, height, (pen) => {
    const next = randomizer(1987);
    const depth = height / boards;
    for (let index = 0; index < boards; index++) {
      board(pen, next, width, index * depth, depth);
      const wear = pen.createLinearGradient(0, index * depth, 0, (index + 1) * depth);
      wear.addColorStop(0, 'rgb(255 205 140 / 0.2)');
      wear.addColorStop(0.06, 'rgb(255 205 140 / 0.05)');
      wear.addColorStop(0.94, 'rgb(20 8 2 / 0)');
      wear.addColorStop(1, 'rgb(20 8 2 / 0.4)');
      pen.fillStyle = wear;
      pen.fillRect(0, index * depth, width, depth);
      pen.fillStyle = 'rgb(9 3 1 / 0.92)';
      pen.fillRect(0, index * depth - 3, width, 6);
    }
    for (let patch = 0; patch < 16; patch++) {
      const [x, y, radius] = [next() * width, next() * height, 90 + next() * 200];
      const faded = pen.createRadialGradient(x, y, 0, x, y, radius);
      faded.addColorStop(0, `rgb(226 168 104 / ${0.08 + next() * 0.12})`);
      faded.addColorStop(1, 'rgb(226 168 104 / 0)');
      pen.fillStyle = faded;
      pen.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    for (let mark = 0; mark < 22; mark++) {
      glassMark(pen, next, next() * width, next() * height, 34 + next() * 26);
    }
    for (let scratch = 0; scratch < 130; scratch++) {
      const [x, y, angle, length] = [next() * width, next() * height, next() * 3, 12 + next() * 95];
      pen.strokeStyle = next() > 0.5 ? 'rgb(250 208 150 / 0.2)' : 'rgb(15 6 2 / 0.32)';
      pen.lineWidth = 0.7 + next();
      pen.beginPath();
      pen.moveTo(x, y);
      pen.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
      pen.stroke();
    }
  });
  texture.wrapS = MirroredRepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(1.7, 1);
  return texture;
}

function petal(pen: Pen, reach: number, spread: number): void {
  pen.beginPath();
  pen.moveTo(0, 0);
  pen.quadraticCurveTo(spread, reach * 0.45, 0, reach);
  pen.quadraticCurveTo(-spread, reach * 0.45, 0, 0);
  pen.fill();
}

export function tiledWall(): CanvasTexture {
  const texture = painted(512, 512, (pen) => {
    const next = randomizer(7);
    for (const [left, top] of [
      [0, 0],
      [256, 0],
      [0, 256],
      [256, 256],
    ]) {
      pen.fillStyle = `hsl(205 ${22 + next() * 10}% ${82 + next() * 5}%)`;
      pen.fillRect(left, top, 256, 256);
      pen.save();
      pen.translate(left + 128, top + 128);
      for (let quarter = 0; quarter < 4; quarter++) {
        pen.rotate(Math.PI / 2);
        pen.fillStyle = '#1f5f9e';
        petal(pen, 84, 34);
        pen.fillStyle = '#7fb0d2';
        petal(pen, 58, 15);
        pen.save();
        pen.rotate(Math.PI / 4);
        pen.fillStyle = '#2b76b3';
        petal(pen, 96, 16);
        pen.restore();
        pen.strokeStyle = '#1b4f86';
        pen.lineWidth = 9;
        pen.beginPath();
        pen.arc(128, 128, 56, Math.PI, Math.PI * 1.5);
        pen.stroke();
      }
      pen.fillStyle = '#e3a23a';
      pen.beginPath();
      pen.arc(0, 0, 13, 0, Math.PI * 2);
      pen.fill();
      pen.restore();
      pen.strokeStyle = 'rgb(52 62 66 / 0.85)';
      pen.lineWidth = 7;
      pen.strokeRect(left, top, 256, 256);
    }
  });
  texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
}

export function beerLabel(): CanvasTexture {
  return painted(1024, 256, (pen) => {
    pen.fillStyle = '#ecd9ac';
    pen.fillRect(0, 0, 1024, 256);
    pen.fillStyle = '#1f5a3c';
    pen.fillRect(0, 18, 1024, 14);
    pen.fillRect(0, 224, 1024, 14);
    for (const center of [256, 768]) {
      pen.fillStyle = '#1f5a3c';
      pen.beginPath();
      pen.ellipse(center, 128, 178, 78, 0, 0, Math.PI * 2);
      pen.fill();
      pen.strokeStyle = '#e09a2b';
      pen.lineWidth = 8;
      pen.stroke();
      pen.fillStyle = '#f5e6bd';
      pen.font = "92px 'Chicle', serif";
      pen.textAlign = 'center';
      pen.textBaseline = 'middle';
      pen.fillText('Gelada', center, 134);
    }
  });
}

export function sodaCan(): CanvasTexture {
  return painted(1024, 512, (pen) => {
    pen.fillStyle = '#1d6b3f';
    pen.fillRect(0, 0, 1024, 512);
    pen.fillStyle = '#e8c04a';
    pen.beginPath();
    pen.moveTo(0, 372);
    for (let x = 0; x <= 1024; x += 8) pen.lineTo(x, 372 + Math.sin((x / 1024) * Math.PI * 4) * 34);
    pen.lineTo(1024, 512);
    pen.lineTo(0, 512);
    pen.fill();
    for (const center of [256, 768]) {
      pen.fillStyle = '#c93a22';
      pen.beginPath();
      pen.arc(center, 196, 104, 0, Math.PI * 2);
      pen.fill();
      pen.fillStyle = '#f7efe0';
      pen.beginPath();
      pen.arc(center + 18, 188, 46, 0, Math.PI * 2);
      pen.fill();
      pen.fillStyle = '#20130c';
      pen.beginPath();
      pen.arc(center + 26, 192, 22, 0, Math.PI * 2);
      pen.fill();
    }
  });
}

export function writtenPaper(): CanvasTexture {
  return painted(256, 256, (pen) => {
    const next = randomizer(5);
    pen.fillStyle = '#f1e4c4';
    pen.fillRect(0, 0, 256, 256);
    pen.strokeStyle = 'rgb(31 95 158 / 0.45)';
    pen.lineWidth = 2;
    for (let y = 34; y < 256; y += 30) {
      pen.beginPath();
      pen.moveTo(0, y);
      pen.lineTo(256, y);
      pen.stroke();
    }
    pen.strokeStyle = '#26364d';
    pen.lineWidth = 4;
    pen.lineCap = 'round';
    for (let y = 26; y < 250; y += 30) {
      pen.beginPath();
      pen.moveTo(20, y);
      const end = 110 + next() * 110;
      for (let x = 24; x < end; x += 7) pen.lineTo(x, y - next() * 13);
      pen.stroke();
    }
  });
}

export function twine(): CanvasTexture {
  const texture = painted(32, 32, (pen) => {
    pen.fillStyle = '#dcbd86';
    pen.fillRect(0, 0, 32, 32);
    pen.strokeStyle = '#8f6a38';
    pen.lineWidth = 6;
    for (const x of [-32, 0, 32]) {
      pen.beginPath();
      pen.moveTo(x, 34);
      pen.lineTo(x + 36, -2);
      pen.stroke();
    }
  });
  texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
}
