import { _decorator, Component } from 'cc';
const { ccclass, property } = _decorator;
/** Passive serialized editor provenance. No runtime callbacks or asset loads. */
@ccclass('Splines.SplinePbrLodBaseline')
export class SplinePbrLodBaseline extends Component {
    @property({ visible: false }) record = '';
}
