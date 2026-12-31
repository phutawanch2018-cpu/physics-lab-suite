/* =========================================================================
 * samples.js - Built-in Physics, Laser & Electrical Lab Sample Datasets
 * Ready-to-run experiments covering every analysis mode in the C++ engine
 * ========================================================================= */

export const SAMPLE_DATASETS = [
  {
    id: 'vt-motion',
    group: 'physics',
    recommendedFit: 'linear',
    domain: { minY: null },
    nameTh: 'การเคลื่อนที่ v–t (พื้นที่ = การกระจัด)',
    nameEn: 'Motion v–t (Area = Displacement)',
    badge: 'Linear · Physics',
    descTh: 'หาความเร่งจากความชัน (m) และระยะการกระจัดจากพื้นที่ใต้กราฟ (∫v dt)',
    descEn: 'Find acceleration from slope and displacement from ∫v dt',
    csv: `t,vel
0.0,1.20
0.5,2.18
1.0,3.25
1.5,4.12
2.0,5.28
2.5,6.15
3.0,7.22
3.5,8.08
4.0,9.19
4.5,10.12
5.0,11.24`,
  },
  {
    id: 'fx-spring',
    group: 'physics',
    recommendedFit: 'linear',
    domain: { minY: null },
    nameTh: 'กฎของฮุค F–x (พื้นที่ = งานสปริง)',
    nameEn: 'Hooke’s Law F–x (Area = Work)',
    badge: 'Linear · Physics',
    descTh: 'หาค่าคงที่สปริง k จากความชัน และพลังงานศักย์ยืดหยุ่นจาก ∫F dx',
    descEn: 'Extract spring constant k from slope and elastic work from ∫F dx',
    csv: `x,force
0.00,0.00
0.02,0.52
0.04,0.98
0.06,1.53
0.08,1.97
0.10,2.54
0.12,3.01
0.14,3.48
0.16,4.05
0.18,4.49
0.20,5.02`,
  },
  {
    id: 'xt-accel',
    group: 'physics',
    recommendedFit: 'quadratic',
    domain: { minY: null },
    nameTh: 'ตำแหน่ง x–t ความเร่งคงที่ (Quadratic)',
    nameEn: 'Position x–t Constant Accel (Quadratic)',
    badge: 'Quadratic · Physics',
    descTh: 'การเคลื่อนที่แบบ x = x₀ + v₀t + ½at² พร้อมกราฟอนุพันธ์ dx/dt',
    descEn: 'Free-fall / constant-acceleration kinematics with derivative view',
    csv: `t,pos
0.0,0.50
0.4,1.38
0.8,2.92
1.2,5.06
1.6,7.92
2.0,11.41
2.4,15.58
2.8,20.38
3.2,25.86
3.6,31.95
4.0,38.72`,
  },
  {
    id: 'rc-charge',
    group: 'electrical',
    recommendedFit: 'exponential',
    domain: { minY: 0 },
    nameTh: 'วงจร RC ชาร์จตัวเก็บประจุ (Exponential)',
    nameEn: 'RC Capacitor Charging (Exponential)',
    badge: 'Exponential · Elec',
    descTh: 'วัดแรงดัน V_C(t) เทียบเวลา เพื่อหาค่า τ = RC จากสมการ Exp Fit',
    descEn: 'Exponential transient response V_C(t) = V₀(1 − e^(−t/τ))',
    csv: `t,vc
0.00,0.00
0.10,0.91
0.20,1.65
0.30,2.24
0.40,2.72
0.50,3.16
0.60,3.48
0.80,4.01
1.00,4.35
1.25,4.61
1.50,4.78
2.00,4.91
2.50,4.96`,
  },
  {
    id: 'vi-ohm',
    group: 'electrical',
    recommendedFit: 'linear',
    domain: { minY: null },
    nameTh: 'กฎของโอห์ม V–I (ความต้านทาน R)',
    nameEn: 'Ohm’s Law V–I (Resistance R)',
    badge: 'Linear · Elec',
    descTh: 'วัดกระแส I และแรงดัน V เพื่อหาค่าความต้านทาน R จากความชัน',
    descEn: 'I–V curve to extract resistance R and uncertainty',
    csv: `I,V
0.05,0.51
0.10,1.02
0.15,1.48
0.20,2.05
0.25,2.49
0.30,3.04
0.35,3.52
0.40,4.01
0.45,4.48
0.50,5.03`,
  },
  {
    id: 'ac-rlc-dual',
    group: 'electrical',
    recommendedFit: 'sinusoidal',
    domain: { minY: null },
    nameTh: 'สัญญาณ AC 2 ช่อง (t, V, I Dual-Y)',
    nameEn: 'AC Dual-Channel (t, V, I Dual-Y)',
    badge: 'Sine · Dual-Y',
    descTh: 'แรงดันและกระแส AC (50 Hz, เฟสต่าง ~36.9°) วิเคราะห์ RMS, P, S, Q, PF, Z',
    descEn: '50 Hz AC voltage & current with lagging phase; computes P, S, Q, PF, |Z|',
    csv: (() => {
      const lines = ['t,V,I'];
      const f = 50;
      const w = 2 * Math.PI * f;
      const vPeak = 12.0;
      const iPeak = 0.24;
      const phi = -36.87 * (Math.PI / 180);
      for (let k = 0; k <= 60; k++) {
        const t = k * 0.001;
        const noiseV = Math.sin(k * 7.3) * 0.08;
        const noiseI = Math.cos(k * 5.1) * 0.002;
        const v = vPeak * Math.sin(w * t) + noiseV;
        const i = iPeak * Math.sin(w * t + phi) + noiseI;
        lines.push(`${t.toFixed(4)},${v.toFixed(4)},${i.toFixed(5)}`);
      }
      return lines.join('\n');
    })(),
  },
  {
    id: 'laser-gaussian-beam',
    group: 'laser',
    recommendedFit: 'gaussian',
    domain: { minY: 0 },
    nameTh: 'โปรไฟล์ลำแสงเลเซอร์ Gaussian (x, I)',
    nameEn: 'Laser Gaussian Beam Profile (x, I)',
    badge: 'Gaussian · Laser',
    descTh: 'วัดความเข้มแสงตามแนวขวาง (mm) เพื่อหาจุดพีค, FWHM และกำลังรวม ∫I dx',
    descEn: 'Transverse intensity scan (mm) for peak, FWHM, and integrated power',
    csv: (() => {
      const lines = ['x_mm,intensity_mw'];
      const iPeak = 14.8;
      const x0 = 0.0;
      const sigma = 1.15;
      for (let k = -16; k <= 16; k++) {
        const x = k * 0.25;
        const noise = Math.sin(k * 3.7) * 0.12;
        const intensity = Math.max(0, iPeak * Math.exp(-0.5 * ((x - x0) / sigma) ** 2) + noise);
        lines.push(`${x.toFixed(2)},${intensity.toFixed(3)}`);
      }
      return lines.join('\n');
    })(),
  },
  {
    id: 'laser-interference',
    group: 'laser',
    recommendedFit: 'sinusoidal',
    domain: { minY: 0 },
    nameTh: 'การแทรกสอดลำแสงเลเซอร์สลิตคู่ (θ, I)',
    nameEn: 'Laser Double-Slit Interference (θ, I)',
    badge: 'Sine · Laser',
    descTh: 'ความเข้มแถบสว่าง-มืดตามมุม (deg) ใช้ตรวจระยะห่างเฟสและคาบการแทรกสอด',
    descEn: 'Angular fringe intensity (deg) for checking phase spacing and period',
    csv: (() => {
      const lines = ['angle_deg,intensity'];
      for (let k = -24; k <= 24; k++) {
        const deg = k * 0.5;
        const rad = (deg * Math.PI) / 180;
        const envelope = Math.exp(-(deg ** 2) / 90);
        const fringe = 0.5 + 0.5 * Math.cos(rad * 18);
        const intensity = 10.0 * envelope * fringe;
        lines.push(`${deg.toFixed(1)},${intensity.toFixed(3)}`);
      }
      return lines.join('\n');
    })(),
  },
  {
    id: 'laser-diode-iv',
    group: 'laser',
    recommendedFit: 'auto',
    domain: { minY: 0 },
    nameTh: 'กราฟ I–V และกำลังแสงเลเซอร์ไดโอด (I, V, P)',
    nameEn: 'Laser Diode I–V & Optical Power (I, V, P)',
    badge: 'Dual-Y · Laser',
    descTh: 'วัดกระแสขับ (mA) เทียบแรงดัน (V) และกำลังแสง (mW) เหนือเกณฑ์ Threshold',
    descEn: 'Drive current (mA) vs forward voltage (V) and optical power (mW)',
    csv: `current_ma,voltage_v,power_mw
10,1.62,0.02
20,1.74,0.05
30,1.83,0.12
40,1.90,0.45
50,1.96,2.10
60,2.01,5.80
70,2.05,10.20
80,2.09,14.90
90,2.13,19.70
100,2.16,24.60`,
  },
];