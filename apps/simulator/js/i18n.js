/* =========================================================================
 * i18n.js - Bilingual UI dictionary for 26-mode Physics Simulation Lab
 * ========================================================================= */

export const SIM_CATEGORIES = [
  {
    id: 'em', icon: '⚡', labelTh: 'ไฟฟ้า & แม่เหล็ก', labelEn: 'Electronics & E&M',
    modes: ['rlc', 'lorentz', 'rcrl', 'sweep', 'bfield', 'emwave3d', 'dipole3d'],
  },
  {
    id: 'mech', icon: '🚀', labelTh: 'กลศาสตร์ & ของไหล', labelEn: 'Mechanics & Fluids',
    modes: ['projectile', 'pendulum', 'shm', 'orbital', 'collision', 'fluid', 'proj3d', 'sphend3d', 'orbital3d', 'lorenz3d'],
  },
  {
    id: 'thermo', icon: '🌡️', labelTh: 'เทอร์โมไดนามิกส์', labelEn: 'Thermodynamics',
    modes: ['cooling', 'heat', 'gas', 'membrane3d'],
  },
  {
    id: 'modern', icon: '🌈', labelTh: 'คลื่น แสง & ฟิสิกส์สมัยใหม่', labelEn: 'Waves, Optics & Modern',
    modes: ['optics', 'wave', 'decay', 'photoelectric', 'hydrogen3d'],
  },
];

export const SIM_I18N = {
  th: {
    appTitle: 'Physics Simulation Lab',
    appSub: '26 โหมดจำลองทางฟิสิกส์ (RK4 / FD / 3D SVG) · ส่งข้อมูลเข้า Lab Analyzer',
    openAnalyzer: 'เปิด Lab Analyzer',
    runSim: 'รันจำลอง',
    sendBtn: 'ส่งเข้า Lab Analyzer →',
    previewTitle: 'ตัวอย่างข้อมูลที่สร้างได้ (CSV Preview)',
    modes: {
      rlc: { name: '1. วงจร RLC อนุกรม (AC)', short: '1. RLC AC', desc: 'Sine/Square/Triangle/Pulse + Noise + ADC Quantization' },
      lorentz: { name: '2. อนุภาค 3D ในสนาม E & B', short: '2. Lorentz 3D', desc: 'การเคลื่อนที่ 3 มิติจากแรงลอเรนตซ์ q(E + v×B)' },
      rcrl: { name: '3. วงจร RC / RL อันดับหนึ่ง', short: '3. RC / RL', desc: 'การชาร์จ–คายประจุตัวเก็บประจุหรือขดลวด (τ = RC, L/R)' },
      sweep: { name: '4. RLC Frequency Sweep (Bode)', short: '4. Bode Sweep', desc: 'กวาดความถี่หาจุดเรโซแนนซ์ f₀, |Z|, Phase และ Bandwidth' },
      bfield: { name: '5. สนามแม่เหล็กตามแนวแกน (Biot–Savart)', short: '5. Helmholtz B(z)', desc: 'เปรียบเทียบขดลวดคู่ (Helmholtz pair) กับขดลวดเดี่ยวตามแกน z' },
      emwave3d: { name: '6. คลื่นแม่เหล็กไฟฟ้า 3D', short: '6. EM Wave 3D', desc: 'การแผ่คลื่น E ⊥ B ⊥ k แบบเส้นตรง วงกลม และวงรี' },
      dipole3d: { name: '7. สนามไฟฟ้าขั้วคู่ 3D', short: '7. Dipole 3D', desc: 'เส้นสนามไฟฟ้า 3 มิติรอบประจุบวกและลบ (+q / −q)' },

      projectile: { name: '1. โปรเจกไทล์มีแรงต้านอากาศ', short: '1. Projectile', desc: 'เปรียบเทียบวิถีมีแรงต้าน (Linear/Quadratic) กับในอุดมคติ' },
      pendulum: { name: '2. ลูกตุ้มไม่เชิงเส้น / มีแรงหน่วง', short: '2. Pendulum', desc: 'จำลองมุม θ(t) และ Phase Space (ω vs θ)' },
      shm: { name: '3. SHM แบบมีแรงหน่วงและแรงขับ', short: '3. Driven SHM', desc: 'Mass–Spring–Damper พร้อมแรงขับ F₀cos(ω_d t) และพลังงานกล' },
      orbital: { name: '4. วงโคจรดาวเคราะห์ / แรงโน้มถ่วง 2D', short: '4. Orbital 2D', desc: 'ปัญหา 2 วัตถุ ตรวจสอบวงโคจรวงกลม วงรี หรือความเร็วหลุดพ้น' },
      collision: { name: '5. การชน 1 มิติ (ยืดหยุ่น/ไม่ยืดหยุ่น)', short: '5. Collision 1D', desc: 'เปรียบเทียบความเร็ว โมเมนตัม และพลังงานจลน์ก่อน–หลังชน' },
      fluid: { name: '6. ของไหลไหลออกจากถัง (Torricelli)', short: '6. Fluid Drain', desc: 'ความสูงระดับน้ำ ความเร็วออก และอัตราการไหลตามหลักแบร์นูลลี' },
      proj3d: { name: '7. โปรเจกไทล์ 3D + แรง Magnus', short: '7. Proj 3D', desc: 'วิถี 3 มิติพร้อมแรงต้านอากาศ ลมขวาง และแรงหมุน Magnus' },
      sphend3d: { name: '8. ลูกตุ้มทรงกลม 3D', short: '8. Sph Pend 3D', desc: 'ลูกตุ้ม 3 มิติแบบกรวยและมีการหมุนควง (Precession)' },
      orbital3d: { name: '9. วงโคจร 3D ปรับมุมเอียง', short: '9. Orbit 3D', desc: 'วงโคจรเคปเลอร์ 3 มิติ ปรับมุมเอียงระนาบวงโคจรได้' },
      lorenz3d: { name: '10. ผีเสื้อคาออส Lorenz 3D', short: '10. Lorenz 3D', desc: 'ระบบสมการไม่เชิงเส้น Lorenz Attractor ในปริภูมิเฟส 3 มิติ' },

      cooling: { name: '1. กฎการเย็นตัวของนิวตัน', short: '1. Cooling', desc: 'อุณหภูมิลดลงแบบเอ็กซ์โปเนนเชียลสู่ T_env' },
      heat: { name: '2. การนำความร้อน 1D (FTCS)', short: '2. Heat 1D', desc: 'สมการแพร่ความร้อนในแท่งโลหะ พร้อมแถบสีอุณหภูมิตลอดความยาว' },
      gas: { name: '3. ก๊าซอุดมคติ P–V (Isothermal & Adiabatic)', short: '3. Ideal Gas P–V', desc: 'เปรียบเทียบกระบวนการอุณหภูมิคงที่และอะเดียแบติก พร้อมงาน ∫P dV' },
      membrane3d: { name: '4. แผ่นสั่น 2 มิติ (3D Mesh)', short: '4. Membrane 3D', desc: 'พื้นผิวคลื่นนิ่ง z(x,y) บนหน้ากลองสี่เหลี่ยมที่ตรึงขอบ' },

      optics: { name: '1. การแทรกสอดและเลี้ยวเบน (สลิตคู่)', short: '1. Double-Slit', desc: 'ความเข้มแสงและแถบริ้วแสงจำลองตามความยาวคลื่น λ' },
      wave: { name: '2. คลื่นนิ่งบนเส้นเชือก (Harmonics)', short: '2. Standing Wave', desc: 'โหมดฮาร์มอนิก n แสดงตำแหน่งบัพ (Nodes) และปฏิบัพ (Antinodes)' },
      decay: { name: '3. การสลายตัวกัมมันตรังสี A → B → C', short: '3. Decay Chain', desc: 'อนุกรมการสลายตัว Bateman และกัมมันตภาพ Activity_A(t)' },
      photoelectric: { name: '4. ปรากฏการณ์โฟโตอิเล็กทริก (V_stop vs f)', short: '4. Photoelectric', desc: 'ส่งเข้า Lab Analyzer เพื่อฟิตเส้นตรงหาค่าคงที่พลังค์ h ได้ทันที' },
      hydrogen3d: { name: '5. ออร์บิทัลไฮโดรเจน 3D', short: '5. H-Atom 3D', desc: 'กลุ่มหมอกความน่าจะเป็น |ψ|² แบบมอนติคาร์โล (1s, 2pz, 3dz²)' },
    },
  },
  en: {
    appTitle: 'Physics Simulation Lab',
    appSub: '26 Physics Simulation Modes (RK4 / FD / 3D SVG) · Connected to Lab Analyzer',
    openAnalyzer: 'Open Lab Analyzer',
    runSim: 'Run Simulation',
    sendBtn: 'Send to Lab Analyzer →',
    previewTitle: 'Generated Data Preview (CSV)',
    modes: {
      rlc: { name: '1. Driven Series RLC (AC)', short: '1. RLC AC', desc: 'Sine/Square/Triangle/Pulse + Noise + ADC Quantization' },
      lorentz: { name: '2. 3D Lorentz Particle (E & B)', short: '2. Lorentz 3D', desc: '3D charged particle motion under q(E + v×B)' },
      rcrl: { name: '3. RC / RL First-Order', short: '3. RC / RL', desc: 'Capacitor/Inductor charging & discharging (τ = RC, L/R)' },
      sweep: { name: '4. RLC Frequency Sweep (Bode)', short: '4. Bode Sweep', desc: 'Sweep frequency for resonance f₀, |Z|, phase, and BW' },
      bfield: { name: '5. Axial Magnetic Field (Biot–Savart)', short: '5. Helmholtz B(z)', desc: 'Compare Helmholtz coil pair vs single loop along axis z' },
      emwave3d: { name: '6. 3D EM Wave Propagation', short: '6. EM Wave 3D', desc: 'Orthogonal E & B propagation with linear/circular/elliptical polarization' },
      dipole3d: { name: '7. 3D Electric Dipole', short: '7. Dipole 3D', desc: '3D electric field line tracing around +q / −q charges' },

      projectile: { name: '1. Projectile with Air Drag', short: '1. Projectile', desc: 'Linear/Quadratic drag vs ideal no-drag trajectory' },
      pendulum: { name: '2. Nonlinear / Damped Pendulum', short: '2. Pendulum', desc: 'Angle θ(t) trace & Phase Space portrait (ω vs θ)' },
      shm: { name: '3. Damped & Driven SHM', short: '3. Driven SHM', desc: 'Mass–Spring–Damper with F₀cos(ω_d t) and mechanical energy' },
      orbital: { name: '4. Orbital Mechanics (2D Gravity)', short: '4. Orbital 2D', desc: 'Two-body central gravity: circular, elliptical, or escape orbit' },
      collision: { name: '5. 1D Collision (Elastic / Inelastic)', short: '5. Collision 1D', desc: 'Compare velocities, momentum, and KE before & after impact' },
      fluid: { name: '6. Fluid Draining (Torricelli)', short: '6. Fluid Drain', desc: 'Tank level, exit speed, and flow rate via Bernoulli principle' },
      proj3d: { name: '7. 3D Projectile + Magnus', short: '7. Proj 3D', desc: '3D trajectory with drag, crosswind, and Magnus spin force' },
      sphend3d: { name: '8. 3D Spherical Pendulum', short: '8. Sph Pend 3D', desc: 'Conical and precessing 3D spherical pendulum' },
      orbital3d: { name: '9. 3D Inclined Orbit', short: '9. Orbit 3D', desc: '3D Keplerian orbit with adjustable inclination' },
      lorenz3d: { name: '10. 3D Lorenz Attractor', short: '10. Lorenz 3D', desc: 'Deterministic chaos butterfly trajectory in 3D phase space' },

      cooling: { name: '1. Newton’s Law of Cooling', short: '1. Cooling', desc: 'Exponential decay toward ambient temperature T_env' },
      heat: { name: '2. 1D Heat Diffusion (FTCS)', short: '2. Heat 1D', desc: 'Explicit finite-difference rod profile with color heat strip' },
      gas: { name: '3. Ideal Gas P–V Process', short: '3. Ideal Gas P–V', desc: 'Isothermal vs Adiabatic expansion & thermodynamic work ∫P dV' },
      membrane3d: { name: '4. 3D Vibrating Membrane', short: '4. Membrane 3D', desc: '2D standing wave surface z(x,y) on a clamped drumhead' },

      optics: { name: '1. Double-Slit Interference', short: '1. Double-Slit', desc: 'Combined diffraction envelope + visual fringe brightness strip' },
      wave: { name: '2. Standing Waves on a String', short: '2. Standing Wave', desc: 'Harmonic mode n with wave speed, nodes, and antinodes' },
      decay: { name: '3. Radioactive Decay Chain A → B → C', short: '3. Decay Chain', desc: 'Bateman decay series & Activity_A(t)' },
      photoelectric: { name: '4. Photoelectric Effect (V_stop vs f)', short: '4. Photoelectric', desc: 'Send to Lab Analyzer to recover Planck’s constant h from slope' },
      hydrogen3d: { name: '5. 3D Hydrogen Orbital', short: '5. H-Atom 3D', desc: 'Monte Carlo 3D probability cloud |ψ|² (1s, 2pz, 3dz²)' },
    },
  },
};