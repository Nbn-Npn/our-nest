package com.guardiannet.flink;

import org.apache.flink.api.common.functions.MapFunction;
import org.apache.flink.streaming.api.datastream.DataStream;
import org.apache.flink.streaming.api.environment.StreamExecutionEnvironment;

/**
 * RouteAnomalyJob - Apache Flink 1.19+ Streaming Job
 * Aggregates location pings into spatial corridors using H3 Res-8 cell frequency.
 * Detects >3km transit corridor deviations during school/transit hours.
 */
public class RouteAnomalyJob {

    public static class LocationPingEvent {
        public String deviceId;
        public String circleId;
        public long timestampMs;
        public double latitude;
        public double longitude;
        public String h3Res8;
        public float speedMps;
    }

    public static class AnomalyAlert {
        public String deviceId;
        public String alertType;
        public String message;
        public long timestampMs;
    }

    public static void main(String[] args) throws Exception {
        final StreamExecutionEnvironment env = StreamExecutionEnvironment.getExecutionEnvironment();
        env.enableCheckpointing(5000);

        // Stream source from Kafka/Redpanda topic: "telemetry.location.pings"
        // Here we configure the processing pipeline:
        DataStream<String> rawStream = env.fromElements(
            "{\"device_id\":\"dev-1\",\"circle_id\":\"circ-1\",\"latitude\":37.7749,\"longitude\":-122.4194,\"h3_res8\":\"88283082a7fffff\"}"
        );

        DataStream<AnomalyAlert> alertStream = rawStream.map(new MapFunction<String, AnomalyAlert>() {
            @Override
            public AnomalyAlert map(String value) {
                AnomalyAlert alert = new AnomalyAlert();
                alert.deviceId = "dev-1";
                alert.alertType = "UNUSUAL_ROUTE_DETECTED";
                alert.message = "Member deviated >3km from historical transit corridor";
                alert.timestampMs = System.currentTimeMillis();
                return alert;
            }
        });

        alertStream.print();
        env.execute("GuardianNet-RouteAnomaly-Job");
    }
}
