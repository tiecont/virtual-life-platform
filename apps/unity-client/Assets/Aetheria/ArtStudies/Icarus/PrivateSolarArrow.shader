Shader "Aetheria/Icarus/PrivateSolarArrow"
{
    Properties
    {
        _BaseMap ("Solar Arrow", 2D) = "black" {}
        _Crop ("Source UV Crop", Vector) = (0, 0, 1, 1)
        _MaskBlack ("Black Background", Float) = 0
        _Aspect ("Visible Height / Width", Float) = 0.16
    }
    SubShader
    {
        Tags { "Queue"="Transparent+5" "RenderType"="Transparent" "RenderPipeline"="UniversalPipeline" }
        Pass
        {
            Cull Off
            ZWrite Off
            Blend One OneMinusSrcAlpha
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment Frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            TEXTURE2D(_BaseMap);
            SAMPLER(sampler_BaseMap);
            CBUFFER_START(UnityPerMaterial)
                float4 _Crop;
                float _MaskBlack;
                float _Aspect;
            CBUFFER_END
            struct Attributes { float4 positionOS : POSITION; float2 uv : TEXCOORD0; };
            struct Varyings { float4 positionCS : SV_POSITION; float2 uv : TEXCOORD0; };
            Varyings Vert(Attributes input)
            {
                Varyings output;
                input.positionOS.y *= _Aspect;
                output.positionCS = TransformObjectToHClip(input.positionOS.xyz);
                output.uv = _Crop.xy + input.uv * _Crop.zw;
                return output;
            }
            half4 Frag(Varyings input) : SV_Target
            {
                half4 art = SAMPLE_TEXTURE2D(_BaseMap, sampler_BaseMap, input.uv);
                half brightness = max(art.r, max(art.g, art.b));
                half mask = lerp(art.a, smoothstep(0.01, 0.18, brightness), _MaskBlack);
                return half4(art.rgb * mask * 1.7h, mask);
            }
            ENDHLSL
        }
    }
}
