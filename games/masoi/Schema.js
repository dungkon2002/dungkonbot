function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
}

module.exports = class Schema {
  constructor() {
    this.id = generateId();
    this.createAt = Date.now();
  }

  upTime() {
    return Date.now() - this.createAt;
  }
};
