import { Component } from 'react';

export default class PageBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }

  render() {
    if (!this.state.failed) return this.props.children;
    return <div className="page-state" role="alert">
      <h2>Не удалось открыть раздел</h2>
      <p>Выберите другой раздел или перезагрузите страницу.</p>
      <button className="button button-primary" onClick={() => location.reload()}>Перезагрузить</button>
    </div>;
  }
}
