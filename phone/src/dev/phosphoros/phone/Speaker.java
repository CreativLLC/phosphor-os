package dev.phosphoros.phone;

import android.content.Context;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import java.util.function.Consumer;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** VOICE OUT: an app's page has no speech of its own (a browser's has), so the phone's speech engine reads for it. */
final class Speaker {
    private final TextToSpeech tts;
    private final Consumer<String[]> tell; // type, key, value
    private boolean ready;

    Speaker(Context c, Consumer<String[]> tell) {
        this.tell = tell;
        tts = new TextToSpeech(c.getApplicationContext(), this::started);
        tts.setOnUtteranceProgressListener(
                new UtteranceProgressListener() {
                    @Override
                    public void onStart(String id) {}

                    @Override
                    public void onDone(String id) {
                        tell.accept(new String[] {"said", "id", id});
                    }

                    @Override
                    public void onError(String id) {
                        tell.accept(new String[] {"said", "id", id});
                    }

                    @Override
                    public void onStop(String id, boolean interrupted) {
                        tell.accept(new String[] {"said", "id", id});
                    }
                });
    }

    private void started(int status) {
        ready = status == TextToSpeech.SUCCESS;
        if (ready) voices();
    }

    /** English voices on this phone (they need no network). */
    void voices() {
        if (!ready) return;
        JSONArray list = new JSONArray();
        try {
            for (Voice v : tts.getVoices())
                if (!v.isNetworkConnectionRequired() && !v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED) && "en".equals(v.getLocale().getLanguage()))
                    list.put(new JSONObject().put("name", v.getName()).put("lang", v.getLocale().toLanguageTag()));
        } catch (JSONException | RuntimeException e) {
            // an engine without a list: its default voice speaks
        }
        tell.accept(new String[] {"voices", "list", list.toString()});
    }

    void say(String id, String text, String voice, float pitch, float rate) {
        if (!ready) {
            tell.accept(new String[] {"said", "id", id});
            return;
        }
        try {
            for (Voice v : tts.getVoices()) if (v.getName().equals(voice)) tts.setVoice(v);
        } catch (RuntimeException e) {
            // keep the default voice
        }
        tts.setPitch(pitch);
        tts.setSpeechRate(rate);
        if (tts.speak(text, TextToSpeech.QUEUE_ADD, null, id) != TextToSpeech.SUCCESS) tell.accept(new String[] {"said", "id", id});
    }

    void hush() {
        tts.stop();
    }

    void close() {
        tts.shutdown();
    }
}
