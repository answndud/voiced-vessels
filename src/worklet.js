// 마이크 소리를 20ms씩 모아 넘긴다. 저장하지 않고, 내보내는 소리도 없다
class Gather extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = Math.round(sampleRate * 0.02);
    this.box = new Float32Array(this.size);
    this.n = 0;
  }
  process([input]) {
    const from = input[0];
    if (from)
      for (let i = 0; i < from.length; i++) {
        this.box[this.n++] = from[i];
        if (this.n === this.size) {
          this.port.postMessage(this.box, [this.box.buffer]);
          this.box = new Float32Array(this.size);
          this.n = 0;
        }
      }
    return true;
  }
}
registerProcessor('gather', Gather);
