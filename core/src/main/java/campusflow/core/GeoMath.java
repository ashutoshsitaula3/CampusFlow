package campusflow.core;

/** Geodesy helpers on a spherical Earth model (mean radius). Error vs. WGS-84 is below ~0.5%. */
public final class GeoMath {
    public static final double EARTH_RADIUS_M = 6_371_008.8;
    private GeoMath() {}

    /** Great-circle distance in metres between two lat/lon points given in degrees. */
    public static double haversine(double lat1, double lon1, double lat2, double lon2) {
        double p1 = Math.toRadians(lat1), p2 = Math.toRadians(lat2);
        double s1 = Math.sin((p2 - p1) / 2), s2 = Math.sin(Math.toRadians(lon2 - lon1) / 2);
        double h = s1 * s1 + Math.cos(p1) * Math.cos(p2) * s2 * s2;
        return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
    }
}
