import {_decorator,Component} from 'cc';
import {SplineRouteController} from 'db://cocos-splines/splines/Components/SplineRouteController';
const {ccclass,property}=_decorator;
@ccclass('CocosSplinesRouteControllerExampleV2')
export class CocosSplinesRouteControllerExampleV2 extends Component{
    @property({type:SplineRouteController}) route:SplineRouteController|null=null;
    public previewOptimizedItinerary(){return this.route?.previewOptimizedItinerary()??null;}
    // Explicit runtime preparation and application are separate calls.
    private recommendation:ReturnType<SplineRouteController['prepareOptimizedWaypointOrder']>|null=null;
    public prepareWaypointOrder(){
        this.recommendation=null;
        return this.recommendation=this.route?.prepareOptimizedWaypointOrder()??null;
    }
    public applyWaypointOrder(){
        const recommendation=this.recommendation;this.recommendation=null;
        return recommendation&&this.route?this.route.applyOptimizedWaypointOrder(recommendation):null;
    }
    private directionalRecommendation:ReturnType<SplineRouteController['prepareDirectionalItinerary']>|null=null;
    public prepareDirectionalItinerary(){
        this.directionalRecommendation=null;
        return this.directionalRecommendation=this.route?.prepareDirectionalItinerary()??null;
    }
    public previewFixedOrderItinerary(){return this.route?.previewFixedOrderItinerary()??null;}
    public prepareFixedOrderDirectionalItinerary(){
        this.directionalRecommendation=null;
        return this.directionalRecommendation=this.route?.prepareFixedOrderDirectionalItinerary()??null;
    }
    public startDirectionalItinerary(){
        const recommendation=this.directionalRecommendation;this.directionalRecommendation=null;
        return recommendation&&this.route?this.route.startPreparedDirectionalItinerary(recommendation):null;
    }
    public getItineraryTelemetry(){return this.route?.getItineraryTelemetry()??null;}
    public exportItineraryEvidence(label='',sampleTimeSeconds:number|null=null){
        return this.route?.exportItineraryEvidence(label,sampleTimeSeconds)??null;
    }
    public startItineraryTrace(label='',capacity=256):void{this.route?.startItineraryTrace(label,capacity);}
    public stopItineraryTrace():boolean{return this.route?.stopItineraryTrace()??false;}
    public exportItineraryTrace(){return this.route?.exportItineraryTrace()??null;}
    public clearItineraryTrace():void{this.route?.clearItineraryTrace();}
    public startItinerary():boolean{return this.route?.startRoute()??false;}
    public pauseItinerary():boolean{return this.route?.pauseRoute()??false;}
    public resumeItinerary():boolean{return this.route?.resumeRoute()??false;}
    public replanItinerary():boolean{return this.route?.replanCurrentWaypoint()??false;}
    public stopItinerary():void{this.route?.stopRoute();}
}
